/**
 * Background sync setting and service lifecycle (Android). On by default once a band is paired;
 * the service stops when the band is unpaired or the user turns it off.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { create } from 'zustand';

import { backgroundSupported, NovaBackground } from '../../modules/nova-background';
import { kv } from '@/lib/kv';

import { useDevice } from './deviceStore';

const KEY = 'background.enabled.v1';
const INTERVAL_MIN = 30;

interface BackgroundState {
  supported: boolean;
  enabled: boolean;
  running: boolean;
  batteryUnrestricted: boolean;
  lastTickAt: number | null;
  init(): Promise<void>;
  setEnabled(on: boolean): Promise<void>;
  refresh(): void;
  openBatterySettings(): void;
}

let initPromise: Promise<void> | null = null;

async function ensureNotificationPermission() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
}

export const useBackground = create<BackgroundState>((set, get) => {
  const apply = async () => {
    if (!backgroundSupported) return;
    const { remembered, permission } = useDevice.getState();
    const want = get().enabled && !!remembered && permission === 'granted';
    if (want && !NovaBackground.isRunning()) {
      await ensureNotificationPermission();
      NovaBackground.start(INTERVAL_MIN, 'NŌVA', 'Conectada a tu pulsera');
    } else if (!want && NovaBackground.isEnabled()) {
      NovaBackground.stop();
    }
    setTimeout(() => get().refresh(), 500);
  };

  return {
    supported: backgroundSupported,
    enabled: true,
    running: false,
    batteryUnrestricted: true,
    lastTickAt: null,

    init() {
      initPromise ??= (async () => {
        const raw = await kv.get(KEY);
        set({ enabled: raw === null ? true : raw === '1' });
        useDevice.subscribe((s, prev) => {
          if (s.remembered?.id !== prev.remembered?.id || s.permission !== prev.permission) void apply();
        });
        await apply();
      })();
      return initPromise;
    },

    async setEnabled(on) {
      await kv.set(KEY, on ? '1' : '0');
      set({ enabled: on });
      await apply();
    },

    refresh() {
      const t = NovaBackground.lastTickAt();
      set({
        running: NovaBackground.isRunning(),
        batteryUnrestricted: NovaBackground.isIgnoringBatteryOptimizations(),
        lastTickAt: t > 0 ? t : null,
      });
    },

    openBatterySettings() {
      NovaBackground.openBatterySettings();
    },
  };
});
