/**
 * Live HR (0x69 type 6) and spot HR (0x69 type 1) on top of the current DeviceSession.
 * - Watchdog: if the band stops sending for STALL_MS, the stream is restarted.
 * - Survives reconnects: if the user is still on a live session, it resumes when the device reconnects.
 */
import { create } from 'zustand';

import { MeasureError, type HrStatus, type LiveHeartRate, type SpotMeasurement } from '@/devices/types';
import { addPoint, emptySeries, statsOf, type LiveSeries, type LiveStats } from '@/features/heart/liveSeries';

import { useDevice } from './deviceStore';

export type LivePhase = 'idle' | 'starting' | 'warming' | 'live' | 'waiting_device';
export type SpotPhase = 'idle' | 'measuring' | 'done' | 'error';

interface HeartRateState {
  live: {
    phase: LivePhase;
    bpm: number | null;
    status: HrStatus;
    series: LiveSeries;
    stats: LiveStats;
    startedAt: number | null;
    lastPacketAt: number | null;
    restarts: number;
  };
  spot: { phase: SpotPhase; startedAt: number | null; bpm: number | null; error: string | null };

  startLive(): void;
  stopLive(): Promise<void>;
  measureSpot(): Promise<void>;
  cancelSpot(): Promise<void>;
}

const STALL_MS = 10_000;
const WATCHDOG_MS = 2_000;

let handle: LiveHeartRate | null = null;
let wantLive = false;
let watchdog: ReturnType<typeof setInterval> | null = null;
let spotHandle: SpotMeasurement | null = null;

const idleLive = (): HeartRateState['live'] => ({
  phase: 'idle',
  bpm: null,
  status: 'ok',
  series: emptySeries(),
  stats: statsOf(emptySeries()),
  startedAt: null,
  lastPacketAt: null,
  restarts: 0,
});

function spotError(e: unknown): string | null {
  if (e instanceof MeasureError) {
    if (e.reason === 'cancelled') return null;
    if (e.reason === 'worn_incorrectly') return 'Ajusta la pulsera: debe quedar firme, un dedo arriba del hueso de la muñeca.';
    return 'La pulsera no obtuvo lectura. Quédate quieto e inténtalo de nuevo.';
  }
  if (e instanceof Error && /timeout/i.test(e.message)) return 'La medición tardó demasiado. Inténtalo de nuevo.';
  return e instanceof Error ? e.message : String(e);
}

export const useHeartRate = create<HeartRateState>((set, get) => {
  const patchLive = (p: Partial<HeartRateState['live']>) => set({ live: { ...get().live, ...p } });

  /** Opens the stream on the current session (if any). */
  const open = () => {
    const session = useDevice.getState().session();
    if (!session || useDevice.getState().status !== 'connected') {
      patchLive({ phase: 'waiting_device', bpm: null });
      return;
    }
    patchLive({ phase: 'starting', lastPacketAt: Date.now() });
    handle = session.liveHeartRate(({ bpm, status }) => {
      if (!wantLive) return;
      const now = Date.now();
      const live = get().live;
      if (bpm > 0) {
        const series = addPoint(live.series, { t: now, bpm });
        set({ live: { ...live, phase: 'live', bpm, status, series, stats: statsOf(series), lastPacketAt: now } });
      } else {
        set({
          live: { ...live, phase: live.phase === 'live' && status === 'ok' ? 'live' : 'warming', status, lastPacketAt: now },
        });
      }
    });
  };

  const close = async () => {
    const h = handle;
    handle = null;
    await h?.stop().catch(() => undefined);
  };

  const tickWatchdog = async () => {
    const { live } = get();
    if (!wantLive || !handle || live.lastPacketAt === null) return;
    if (Date.now() - live.lastPacketAt < STALL_MS) return;
    patchLive({ restarts: live.restarts + 1 });
    await close();
    if (wantLive) open();
  };

  // Follow the device connection: pause on drop, resume on reconnect.
  useDevice.subscribe((s, prev) => {
    if (s.status === prev.status) return;
    if (s.status === 'connected' && wantLive && !handle) open();
    if (s.status !== 'connected') {
      handle = null; // the session (and its channel) is gone; nothing to stop
      if (wantLive) patchLive({ phase: 'waiting_device', bpm: null });
      if (spotHandle) {
        spotHandle = null;
        set({ spot: { ...get().spot, phase: 'error', error: 'Se perdió la conexión con la pulsera.' } });
      }
    }
  });

  return {
    live: idleLive(),
    spot: { phase: 'idle', startedAt: null, bpm: null, error: null },

    startLive() {
      if (wantLive) return;
      wantLive = true;
      set({ live: { ...idleLive(), startedAt: Date.now() } });
      open();
      watchdog = setInterval(() => void tickWatchdog(), WATCHDOG_MS);
    },

    async stopLive() {
      wantLive = false;
      if (watchdog) clearInterval(watchdog);
      watchdog = null;
      patchLive({ phase: 'idle', bpm: null });
      await close();
    },

    async measureSpot() {
      if (spotHandle) return;
      if (wantLive) await get().stopLive();
      const session = useDevice.getState().session();
      if (!session) {
        set({ spot: { phase: 'error', startedAt: null, bpm: null, error: 'Conecta tu pulsera primero.' } });
        return;
      }
      set({ spot: { phase: 'measuring', startedAt: Date.now(), bpm: null, error: null } });
      const h = session.measureHeartRate();
      spotHandle = h;
      try {
        const bpm = await h.result;
        if (spotHandle === h) set({ spot: { ...get().spot, phase: 'done', bpm } });
      } catch (e) {
        const error = spotError(e);
        if (spotHandle === h) set({ spot: { ...get().spot, phase: error ? 'error' : 'idle', error } });
      } finally {
        if (spotHandle === h) spotHandle = null;
      }
    },

    async cancelSpot() {
      const h = spotHandle;
      if (!h) return;
      await h.cancel();
    },
  };
});
