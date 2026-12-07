/**
 * Device connection state: pairing, remembering, auto-reconnect, battery.
 * The live DeviceSession lives outside the store (not serializable); the store holds what the UI shows.
 */
import { create } from 'zustand';

import { createTransport } from '@/ble';
import { hasBlePermissions, requestBlePermissions, type PermissionResult } from '@/ble/permissions';
import type { AdapterState, ScanResult, Unsubscribe } from '@/ble/types';
import { MockTransport } from '@/devices/mock/MockTransport';
import { backoffMs } from '@/devices/reconnect';
import { adapterByModel, adapterFor, allNamePrefixes } from '@/devices/registry';
import type { DeviceInfo, DeviceModel, DeviceSession } from '@/devices/types';
import { lowBatteryAlert, lowBatteryText, NO_ALERTS, type LowBatteryState } from '@/features/device/lowBattery';
import { kv } from '@/lib/kv';
import { notifyNow } from '@/lib/notifications';
import type { Battery } from '@/protocol';

import { useLiveActivity } from './liveActivityStore';
import { ageOf, useProfile, type Profile } from './profileStore';

export type ConnectionStatus = 'idle' | 'scanning' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface RememberedDevice {
  id: string;
  name: string;
  model: DeviceModel;
}

interface DeviceState {
  ready: boolean;
  transportKind: 'native' | 'mock';
  bluetooth: AdapterState;
  permission: PermissionResult | 'unknown';
  status: ConnectionStatus;
  found: ScanResult[];
  remembered: RememberedDevice | null;
  info: DeviceInfo | null;
  battery: (Battery & { at: number }) | null;
  lastError: string | null;
  reconnectAttempt: number;
  nextRetryAt: number | null;

  init(): Promise<void>;
  requestPermission(): Promise<PermissionResult>;
  startScan(): Promise<void>;
  stopScan(): Promise<void>;
  pair(r: ScanResult): Promise<boolean>;
  reconnectNow(): Promise<void>;
  unpair(): Promise<void>;
  refreshBattery(): Promise<void>;
  findDevice(): Promise<void>;
  session(): DeviceSession | null;
  /** Mock transport only: simulate the band dropping the connection. */
  simulateDrop(): void;
}

const KEY = 'device.remembered.v1';
const LOW_KEY = 'device.lowBattery.v1';

/** Notifies once at 20 % and once more at 10 % per discharge (state kept across restarts). */
async function checkLowBattery(level: number, charging: boolean, name: string) {
  const raw = await kv.get(LOW_KEY);
  const st = raw ? (JSON.parse(raw) as LowBatteryState) : NO_ALERTS;
  const { alert, next } = lowBatteryAlert(level, charging, st);
  if (next.warned !== st.warned || next.critical !== st.critical) await kv.set(LOW_KEY, JSON.stringify(next));
  if (alert) {
    const t = lowBatteryText(alert, level, name);
    await notifyNow(t.title, t.body).catch(() => undefined);
  }
}
const BATTERY_POLL_MS = 10 * 60 * 1000;
const SCAN_SECONDS = 12;

const transport = createTransport();
let session: DeviceSession | null = null;
let sessionUnsubs: Unsubscribe[] = [];
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let batteryTimer: ReturnType<typeof setInterval> | null = null;
let userDisconnect = false;
let initPromise: Promise<void> | null = null;

function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/timeout/i.test(msg)) return 'La pulsera no respondió a tiempo.';
  if (/not found|not advertising|Device not found/i.test(msg))
    return 'No encontramos la pulsera. Acércala al teléfono y verifica que QRing esté cerrada.';
  if (/Bluetooth is off/i.test(msg)) return 'El Bluetooth está apagado.';
  if (/disconnected|not connected|connection.*(lost|closed)|status ?(8|19|133)/i.test(msg))
    return 'Se perdió la conexión con la pulsera. Verifica que esté cerca y con batería.';
  return msg;
}

/** The band computes kcal and distance from these (0x0A), so it must hear about every change. */
const sendProfile = (s: DeviceSession, p: Profile | null) =>
  p
    ? s.setUserProfile({ age: ageOf(p), heightCm: p.heightCm, weightKg: p.weightKg, sex: p.sex }).catch(() => undefined)
    : undefined;

// Editing weight/height/sex/birth year while connected re-sends the profile right away (not only on reconnect).
useProfile.subscribe((st, prev) => {
  const a = st.profile;
  const b = prev.profile;
  if (!session || !a || !b) return;
  if (a.weightKg !== b.weightKg || a.heightCm !== b.heightCm || a.sex !== b.sex || a.birthYear !== b.birthYear)
    void sendProfile(session, a);
});

export const useDevice = create<DeviceState>((set, get) => {
  const clearRetry = () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    set({ nextRetryAt: null });
  };

  const setBattery = (level: number, charging: boolean) => {
    set({ battery: { level, charging, at: Date.now() } });
    void checkLowBattery(level, charging, 'Nova Band');
  };

  const dropSession = () => {
    sessionUnsubs.splice(0).forEach((u) => u());
    if (batteryTimer) clearInterval(batteryTimer);
    batteryTimer = null;
    session = null;
  };

  const scheduleReconnect = () => {
    const { remembered, bluetooth } = get();
    if (!remembered || bluetooth !== 'on' || userDisconnect) return;
    clearRetry();
    const attempt = get().reconnectAttempt;
    const delay = backoffMs(attempt);
    set({ status: 'reconnecting', reconnectAttempt: attempt + 1, nextRetryAt: Date.now() + delay });
    retryTimer = setTimeout(() => void connectRemembered(true), delay);
  };

  const onConnected = async (s: DeviceSession) => {
    session = s;
    sessionUnsubs.push(
      s.onEvent((e) => {
        if (e.event === 'battery') setBattery(e.level, e.charging);
        if (e.event === 'live_activity') useLiveActivity.getState().record(e);
      }),
    );
    set({ status: 'connected', info: s.info, lastError: null, reconnectAttempt: 0, nextRetryAt: null });
    await get().refreshBattery();
    batteryTimer = setInterval(() => void get().refreshBattery(), BATTERY_POLL_MS);
    await sendProfile(s, useProfile.getState().profile);
  };

  const connectRemembered = async (isRetry = false) => {
    const { remembered, status } = get();
    if (!remembered || session || status === 'connecting') return;
    const adapter = adapterByModel(remembered.model);
    if (!adapter) return;
    clearRetry();
    userDisconnect = false;
    set({ status: isRetry ? 'reconnecting' : 'connecting' });
    try {
      await onConnected(await adapter.connect(transport, remembered.id));
    } catch (e) {
      set({ lastError: friendly(e) });
      scheduleReconnect();
    }
  };

  return {
    ready: false,
    transportKind: transport.kind,
    bluetooth: 'unknown',
    permission: 'unknown',
    status: 'idle',
    found: [],
    remembered: null,
    info: null,
    battery: null,
    lastError: null,
    reconnectAttempt: 0,
    nextRetryAt: null,

    session: () => session,

    simulateDrop() {
      if (transport instanceof MockTransport) transport.dropConnection();
    },

    init() {
      initPromise ??= (async () => {
        const raw = await kv.get(KEY);
        const remembered = raw ? (JSON.parse(raw) as RememberedDevice) : null;
        const permitted = await hasBlePermissions();
        set({ remembered, permission: permitted ? 'granted' : 'unknown' });

        if (permitted) await transport.start();
        set({ bluetooth: permitted ? await transport.state() : 'unknown', ready: true });

        transport.onStateChange((bt) => {
          set({ bluetooth: bt });
          if (bt === 'on') void connectRemembered();
          else {
            clearRetry();
            if (session) dropSession();
            set({ status: get().remembered ? 'disconnected' : 'idle' });
          }
        });
        transport.onDisconnect((id) => {
          if (!session || session.id !== id) return;
          dropSession();
          set({ status: 'disconnected' });
          if (!userDisconnect) scheduleReconnect();
        });
        transport.onRestore((ids) => {
          if (get().remembered && ids.includes(get().remembered!.id)) void connectRemembered();
        });

        if (remembered && permitted && get().bluetooth === 'on') await connectRemembered();
        else if (remembered) set({ status: 'disconnected' });
      })();
      return initPromise;
    },

    async requestPermission() {
      const r = await requestBlePermissions();
      set({ permission: r });
      if (r === 'granted') {
        await transport.start();
        set({ bluetooth: await transport.state() });
      }
      return r;
    },

    async startScan() {
      if (get().status === 'scanning') return;
      set({ status: 'scanning', found: [], lastError: null });
      try {
        await transport.scan({ seconds: SCAN_SECONDS, namePrefixes: allNamePrefixes() }, (r) => {
          if (!adapterFor(r)) return;
          const found = get().found.filter((f) => f.id !== r.id);
          set({ found: [...found, r].sort((a, b) => b.rssi - a.rssi) });
        });
      } catch (e) {
        set({ lastError: friendly(e) });
      } finally {
        if (get().status === 'scanning') set({ status: session ? 'connected' : get().remembered ? 'disconnected' : 'idle' });
      }
    },

    async stopScan() {
      await transport.stopScan();
    },

    async pair(r) {
      const adapter = adapterFor(r);
      if (!adapter) return false;
      await transport.stopScan().catch(() => undefined);
      clearRetry();
      if (session) {
        userDisconnect = true;
        await session.disconnect();
        dropSession();
      }
      userDisconnect = false;
      set({ status: 'connecting', lastError: null });
      try {
        const s = await adapter.connect(transport, r.id);
        const remembered: RememberedDevice = { id: r.id, name: r.name, model: adapter.model };
        await kv.set(KEY, JSON.stringify(remembered));
        set({ remembered });
        await onConnected(s);
        return true;
      } catch (e) {
        set({ status: get().remembered ? 'disconnected' : 'idle', lastError: friendly(e) });
        return false;
      }
    },

    async reconnectNow() {
      set({ reconnectAttempt: 0 });
      await connectRemembered();
    },

    async unpair() {
      userDisconnect = true;
      clearRetry();
      const s = session;
      dropSession();
      await s?.disconnect();
      await kv.remove(KEY);
      set({ remembered: null, info: null, battery: null, status: 'idle', lastError: null, reconnectAttempt: 0 });
    },

    async refreshBattery() {
      if (!session) return;
      try {
        const b = await session.battery();
        setBattery(b.level, b.charging);
      } catch (e) {
        set({ lastError: friendly(e) });
      }
    },

    async findDevice() {
      await session?.findDevice();
    },
  };
});
