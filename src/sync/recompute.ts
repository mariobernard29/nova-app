/**
 * Recomputes daily_metrics from raw data after each sync (docs/PLAN.md §5).
 * Days are processed oldest → newest because baselines (30 nights), sleep debt and training load
 * depend on the previous days' rows.
 */
import type { HealthRepo } from '@/db/healthRepo';
import { MetricsRepo, type DailyMetricsRow } from '@/db/metricsRepo';
import { addDays, daysBetween, localDateOf, localTimeMs, toSec, type LocalDate } from '@/lib/dates';
import { mean } from '@/metrics/baseline';
import { ALGO_VERSION, BASELINE, READINESS } from '@/metrics/config';
import {
  baselinesFrom,
  readinessScore,
  recoveryScore,
  restingHr,
  sleepScore,
  strainScore,
  trainingLoad,
  type NightInputs,
  type SleepNightLite,
} from '@/metrics/scores';

export interface RecomputeOptions {
  now?: Date;
  /** Days to recompute when there is history already (today included). */
  days?: number;
  age?: number;
  /** Sleep goal from the profile (base of the sleep need). */
  sleepGoalMin?: number;
}

const dayRange = (d: LocalDate) => [toSec(localTimeMs(d)), toSec(localTimeMs(addDays(d, 1)))] as const;

function nightInputs(repo: HealthRepo, night: SleepNightLite | null): NightInputs {
  if (!night) return { hrv: null, rhr: null, temp: null, spo2: null };
  const [a, b] = [night.startTs, night.endTs];
  const hrv = repo.seriesBetween('hrv_samples', a, b).map((x) => x.value);
  const temp = repo.seriesBetween('temp_samples', a, b).map((x) => x.value);
  const spo2 = repo.spo2Between(a - 3600, b).map((x) => (x.min + x.max) / 2); // hourly rows start on the hour
  const round = (v: number | null, k = 10) => (v === null ? null : Math.round(v * k) / k);
  return {
    hrv: round(mean(hrv)),
    rhr: restingHr(repo.hrBetween(a, b)),
    temp: round(mean(temp), 100),
    spo2: round(mean(spo2)),
  };
}

export function computeDay(
  repo: HealthRepo,
  metrics: MetricsRepo,
  deviceId: string,
  date: LocalDate,
  opts: RecomputeOptions = {},
): DailyMetricsRow {
  const night = repo.sleepNight(deviceId, date);
  const inputs = nightInputs(repo, night);

  const prevRows = metrics.before(date, Math.max(BASELINE.windowDays, READINESS.ctlDays));
  const prevNights: NightInputs[] = prevRows.map((r) => ({ hrv: r.hrv, rhr: r.rhr, temp: r.temp, spo2: r.spo2 }));
  const b = baselinesFrom(prevNights);

  const previousSleep = Array.from({ length: 7 }, (_, i) => repo.sleepNight(deviceId, addDays(date, -(i + 1)))).filter(
    (n): n is NonNullable<typeof n> => n !== null,
  );
  const yesterday = prevRows.find((r) => r.date === addDays(date, -1)) ?? null;

  const sleep = night ? sleepScore(night, previousSleep, yesterday?.strain ?? null, opts.sleepGoalMin) : null;
  const recovery = recoveryScore(inputs, b);

  const [a, z] = dayRange(date);
  const activity = repo.activityBetween(a, z);
  const hr = repo.hrBetween(a, z);
  const strain =
    hr.length || activity.length
      ? strainScore({
          hr,
          hourlySteps: activity.map((x) => ({ hourStartTs: x.ts, steps: x.steps })),
          age: opts.age,
          restingHr: b.rhr?.mean ?? inputs.rhr,
        })
      : null;

  const load = trainingLoad(prevRows.map((r) => r.strain));
  const tempDev = inputs.temp !== null && b.temp ? Math.round((inputs.temp - b.temp.mean) * 100) / 100 : null;
  const readiness = recovery && sleep ? readinessScore(recovery.score, sleep.score, load, { spo2: inputs.spo2, tempDev }) : null;

  const hasData = night !== null || hr.length > 0 || activity.length > 0;
  return {
    date,
    device_id: deviceId,
    status: !hasData ? 'no_data' : readiness ? 'ok' : 'calibrating',
    readiness: readiness?.score ?? null,
    readiness_label: readiness?.label ?? null,
    recovery: recovery?.score ?? null,
    recovery_zone: recovery?.zone ?? null,
    sleep_score: sleep?.score ?? null,
    sleep_min: sleep?.durationMin ?? null,
    in_bed_min: sleep?.inBedMin ?? null,
    efficiency: sleep ? Math.round(sleep.efficiency * 1000) / 1000 : null,
    latency_min: sleep?.latencyMin ?? null,
    consistency: sleep?.consistency === null || !sleep ? null : Math.round(sleep.consistency),
    sleep_need_min: sleep?.needMin ?? null,
    deep_min: sleep?.deepMin ?? null,
    rem_min: sleep?.remMin ?? null,
    strain: strain?.score ?? null,
    strain_level: strain?.level ?? null,
    trimp: strain?.trimp ?? null,
    training_load: load,
    rhr: inputs.rhr,
    hrv: inputs.hrv,
    temp: inputs.temp,
    temp_dev: tempDev,
    spo2: inputs.spo2,
    steps: activity.reduce((s, x) => s + x.steps, 0) || null,
    kcal: activity.length ? Math.round(activity.reduce((s, x) => s + x.kcal, 0)) : null,
    algo_version: ALGO_VERSION,
    computed_at: Math.floor(Date.now() / 1000),
  };
}

/** Recomputes the last `days` days (or everything since the oldest data on the first run). Returns rows written. */
export function recomputeMetrics(repo: HealthRepo, deviceId: string, opts: RecomputeOptions = {}): DailyMetricsRow[] {
  const metrics = new MetricsRepo(repo.db);
  const today = localDateOf(opts.now ?? new Date());
  const { hrTs, nightOf } = repo.earliestData();
  const candidates = [hrTs !== null ? localDateOf(new Date(hrTs * 1000)) : null, nightOf].filter((d): d is string => d !== null);
  if (candidates.length === 0) return [];
  const oldest = candidates.sort()[0];
  const span = daysBetween(oldest, today);
  const stale =
    repo.db.all<{ n: number }>('SELECT COUNT(*) AS n FROM daily_metrics WHERE algo_version < ?', [ALGO_VERSION])[0].n > 0;
  const back = metrics.count() === 0 || stale ? span : Math.min(span, (opts.days ?? 8) - 1);
  const out: DailyMetricsRow[] = [];
  repo.db.tx(() => {
    for (let i = back; i >= 0; i--) {
      const row = computeDay(repo, metrics, deviceId, addDays(today, -i), opts);
      metrics.upsert(row);
      out.push(row);
    }
  });
  return out;
}
