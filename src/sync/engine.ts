/**
 * History sync: band → local DB (docs/PLAN.md §3.3).
 * - Incremental: per data type, a cursor stores the last *complete* local day. Today and yesterday are
 *   always re-read (still changing); older missing days are fetched back to the band's 7-day limit.
 * - Idempotent: all writes are upserts keyed by (device, ts), so re-syncing changes nothing.
 * - Isolated: one data type failing doesn't stop the others; transient timeouts are retried.
 * Pure TS (no RN): runs in tests against the fake band and node:sqlite.
 */
import type { HealthRepo, SyncLogRow } from '@/db/healthRepo';
import type { DeviceSession } from '@/devices/types';
import { addDays, daysBetween, localDateOf, localTimeMs, toSec, type LocalDate } from '@/lib/dates';

export const MAX_DAYS_BACK = 6; // the Y25 keeps today + 6 previous days

export type DataType = 'activity' | 'heart_rate' | 'stress' | 'hrv' | 'sleep' | 'spo2' | 'temperature';

export interface SyncProgress {
  step: DataType;
  index: number;
  total: number;
}

export interface SyncOptions {
  trigger: string;
  deviceName?: string;
  now?: Date;
  retries?: number;
  onProgress?: (p: SyncProgress) => void;
}

export interface SyncResult {
  status: SyncLogRow['status'];
  items: number;
  perType: Partial<Record<DataType, { items: number; days?: number; error?: string }>>;
  durationMs: number;
}

/** Day offsets (0 = today) to request for a day-based type given its cursor. */
export function daysToFetch(cursor: LocalDate | null, today: LocalDate): number[] {
  const back = cursor === null ? MAX_DAYS_BACK : Math.min(MAX_DAYS_BACK, Math.max(1, daysBetween(cursor, today)));
  return Array.from({ length: back + 1 }, (_, i) => i);
}

const isTransient = (e: unknown) => e instanceof Error && /timeout/i.test(e.message);

async function retry<T>(fn: () => Promise<T>, retries: number): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= retries || !isTransient(e)) throw e;
    }
  }
}

interface Job {
  type: DataType;
  dayBased: boolean;
  enabled: boolean;
  run(days: number[]): Promise<number>;
}

export async function syncHistory(session: DeviceSession, repo: HealthRepo, opts: SyncOptions): Promise<SyncResult> {
  const t0 = Date.now();
  const now = opts.now ?? new Date();
  const today = localDateOf(now);
  const yesterday = addDays(today, -1);
  const id = session.id;
  const caps = session.info.capabilities;
  const r = <T>(fn: () => Promise<T>) => retry(fn, opts.retries ?? 2);
  const ts = (date: LocalDate, minutes: number) => toSec(localTimeMs(date, minutes));

  repo.upsertDevice({
    id,
    name: opts.deviceName ?? session.info.model,
    model: session.info.model,
    firmware: session.info.firmware,
    hardware: session.info.hardware,
    capabilities: caps ? JSON.stringify(caps) : null,
    lastSeenAt: toSec(now.getTime()),
  });

  const jobs: Job[] = [
    {
      type: 'activity',
      dayBased: true,
      enabled: true,
      async run(days) {
        let n = 0;
        for (const d of days) {
          const recs = await r(() => session.activityDay(d));
          n += repo.upsertActivity(
            id,
            recs.map((x) => ({ ts: ts(x.date, x.quarter * 15), steps: x.steps, kcal: x.kcal, distanceM: x.distanceM })),
          );
        }
        return n;
      },
    },
    {
      type: 'heart_rate',
      dayBased: true,
      enabled: true,
      async run(days) {
        let n = 0;
        for (const d of days) {
          const date = addDays(today, -d);
          const day = await r(() => session.heartRateDay(date, now));
          if (!day) continue;
          const rows = day.bpm.flatMap((bpm, i) => (bpm > 0 ? [{ ts: ts(date, i * day.intervalMin), bpm }] : []));
          n += repo.upsertHr(id, rows);
        }
        return n;
      },
    },
    {
      type: 'stress',
      dayBased: false,
      enabled: caps?.stress ?? true,
      async run() {
        const v = await r(() => session.stressToday());
        if (!v) return 0;
        return repo.upsertSeries(
          'stress_samples',
          id,
          v.flatMap((value, i) => (value > 0 ? [{ ts: ts(today, i * 30), value }] : [])),
        );
      },
    },
    {
      type: 'hrv',
      dayBased: true,
      enabled: caps?.hrv ?? true,
      async run(days) {
        let n = 0;
        for (const d of days) {
          const date = addDays(today, -d);
          const v = await r(() => session.hrvDay(d));
          if (!v) continue;
          n += repo.upsertSeries(
            'hrv_samples',
            id,
            v.flatMap((value, i) => (value > 0 ? [{ ts: ts(date, i * 30), value }] : [])),
          );
        }
        return n;
      },
    },
    {
      type: 'sleep',
      dayBased: false,
      enabled: caps?.newSleepProtocol ?? true,
      async run() {
        let n = 0;
        for (const night of await r(() => session.sleepHistory())) {
          const nightOf = addDays(today, -night.daysAgo);
          n += repo.replaceSleep(id, {
            nightOf,
            startTs: ts(nightOf, night.startMin),
            endTs: ts(nightOf, night.endMin),
            segments: night.stages
              .filter((s) => s.minutes > 0)
              .map((s) => ({ startTs: ts(nightOf, s.startMin), minutes: s.minutes, stage: s.stage })),
          });
        }
        return n;
      },
    },
    {
      type: 'spo2',
      dayBased: false,
      enabled: caps?.spo2 ?? true,
      async run() {
        let n = 0;
        for (const day of await r(() => session.spo2History())) {
          const date = addDays(today, -day.daysAgo);
          n += repo.upsertSpo2(
            id,
            day.hourly.filter((h) => h.min > 0 && h.max > 0).map((h) => ({ ts: ts(date, h.hour * 60), min: h.min, max: h.max })),
          );
        }
        return n;
      },
    },
    {
      type: 'temperature',
      dayBased: false,
      enabled: caps?.temperature ?? true,
      async run() {
        let n = 0;
        for (const day of await r(() => session.temperatureHistory())) {
          const date = addDays(today, -day.daysAgo);
          n += repo.upsertSeries(
            'temp_samples',
            id,
            day.celsius.flatMap((value, i) => (value !== null ? [{ ts: ts(date, i * 30), value }] : [])),
          );
        }
        return n;
      },
    },
  ];

  const active = jobs.filter((j) => j.enabled);
  const logId = repo.logStart(id, opts.trigger, t0);
  const perType: SyncResult['perType'] = {};
  let items = 0;
  let failed = 0;

  for (const [index, job] of active.entries()) {
    opts.onProgress?.({ step: job.type, index, total: active.length });
    const days = job.dayBased ? daysToFetch(repo.getCursor(id, job.type), today) : [0];
    try {
      const n = await job.run(days);
      items += n;
      perType[job.type] = job.dayBased ? { items: n, days: days.length } : { items: n };
      if (job.dayBased) repo.setCursor(id, job.type, yesterday, now.getTime());
    } catch (e) {
      failed++;
      perType[job.type] = { items: 0, error: e instanceof Error ? e.message : String(e) };
    }
  }

  const status: SyncResult['status'] = failed === 0 ? 'ok' : failed === active.length ? 'error' : 'partial';
  const errors = Object.entries(perType)
    .filter(([, v]) => v?.error)
    .map(([k, v]) => `${k}: ${v!.error}`);
  repo.logFinish(logId, { status, items, detail: perType, error: errors.join('; ') || null });
  return { status, items, perType, durationMs: Date.now() - t0 };
}
