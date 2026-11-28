/**
 * Foreground history sync: on connect, every 30 min while connected, and on demand.
 * Background sync (Android foreground service / iOS state restoration) comes in M3b.
 */
import { create } from 'zustand';

import { getHealthRepo } from '@/db';
import type { HealthRepo } from '@/db/healthRepo';
import { syncHistory, type SyncProgress, type SyncResult } from '@/sync/engine';

import { useDevice } from './deviceStore';
import { useHeartRate } from './heartRateStore';

const PERIOD_MS = 30 * 60 * 1000;
const AFTER_CONNECT_MS = 1500;
/** Don't auto-sync again if the last sync is this recent (reconnect storms). */
const MIN_GAP_MS = 2 * 60 * 1000;

interface SyncState {
  status: 'idle' | 'syncing';
  progress: SyncProgress | null;
  last: { at: number; status: SyncResult['status']; items: number } | null;
  lastError: string | null;
  /** Bumped after every sync so screens re-query the DB. */
  dataVersion: number;

  init(): Promise<void>;
  syncNow(trigger?: string): Promise<SyncResult | null>;
  repo(): Promise<HealthRepo>;
}

let timer: ReturnType<typeof setInterval> | null = null;
let initPromise: Promise<void> | null = null;

const STEP_LABEL: Record<SyncProgress['step'], string> = {
  activity: 'actividad',
  heart_rate: 'frecuencia cardiaca',
  stress: 'estrés',
  hrv: 'HRV',
  sleep: 'sueño',
  spo2: 'SpO₂',
  temperature: 'temperatura',
};
export const stepLabel = (s: SyncProgress['step']) => STEP_LABEL[s];

export const useSync = create<SyncState>((set, get) => {
  const liveBusy = () => {
    const hr = useHeartRate.getState();
    return hr.live.phase !== 'idle' || hr.spot.phase === 'measuring';
  };

  const auto = (trigger: string) => {
    const { last, status } = get();
    if (status === 'syncing' || liveBusy()) return;
    if (last && Date.now() - last.at < MIN_GAP_MS) return;
    void get().syncNow(trigger);
  };

  return {
    status: 'idle',
    progress: null,
    last: null,
    lastError: null,
    dataVersion: 0,

    repo: () => getHealthRepo(),

    init() {
      initPromise ??= (async () => {
        try {
          const repo = await getHealthRepo();
          const l = repo.lastSuccessfulSync();
          if (l) set({ last: { at: (l.finished_at ?? l.started_at) * 1000, status: l.status, items: l.items } });
        } catch (e) {
          set({ lastError: e instanceof Error ? e.message : String(e) });
        }

        useDevice.subscribe((s, prev) => {
          if (s.status === prev.status) return;
          if (s.status === 'connected') {
            setTimeout(() => auto('connect'), AFTER_CONNECT_MS);
            timer ??= setInterval(() => auto('periodic'), PERIOD_MS);
          } else if (timer) {
            clearInterval(timer);
            timer = null;
          }
        });
        if (useDevice.getState().status === 'connected') auto('connect');
      })();
      return initPromise;
    },

    async syncNow(trigger = 'manual') {
      const session = useDevice.getState().session();
      if (!session || get().status === 'syncing') return null;
      if (liveBusy()) {
        set({ lastError: 'Detén la medición de frecuencia cardiaca para sincronizar.' });
        return null;
      }
      set({ status: 'syncing', progress: null, lastError: null });
      try {
        const repo = await getHealthRepo();
        const r = await syncHistory(session, repo, {
          trigger,
          deviceName: useDevice.getState().remembered?.name,
          onProgress: (progress) => set({ progress }),
        });
        set({
          last: { at: Date.now(), status: r.status, items: r.items },
          lastError:
            r.status === 'ok'
              ? null
              : `No se pudo sincronizar: ${Object.entries(r.perType)
                  .filter(([, v]) => v?.error)
                  .map(([k]) => STEP_LABEL[k as SyncProgress['step']])
                  .join(', ')}.`,
        });
        return r;
      } catch (e) {
        set({ lastError: e instanceof Error ? e.message : String(e) });
        return null;
      } finally {
        set({ status: 'idle', progress: null, dataVersion: get().dataVersion + 1 });
      }
    },
  };
});
