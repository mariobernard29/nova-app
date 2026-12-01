/** Health monitor and trend read-models over daily_metrics (pure; testable with node:sqlite). */
import { MetricsRepo, type DailyMetricsRow } from '@/db/metricsRepo';
import type { SqlDb } from '@/db/sql';
import { addDays, type LocalDate } from '@/lib/dates';
import { baselineOf, mean, type Baseline } from '@/metrics/baseline';
import { BASELINE } from '@/metrics/config';
import { healthStatus, type HealthStatus } from '@/metrics/scores';

export type VitalKey = 'rhr' | 'hrv' | 'spo2' | 'temp';

export interface Vital {
  key: VitalKey;
  value: number | null;
  baseline: Baseline | null;
  status: HealthStatus;
  /** Personal range μ ± 1.5σ (with the SD floor), when calibrated. */
  range: [number, number] | null;
}

const SD_MIN: Record<VitalKey, number> = {
  rhr: BASELINE.sdMin.rhr,
  hrv: BASELINE.sdMin.hrv,
  spo2: BASELINE.sdMin.spo2,
  temp: BASELINE.sdMin.temp,
};

export function vitalsFor(db: SqlDb, date: LocalDate): { vitals: Vital[]; allNormal: boolean; outOfRange: number } {
  const m = new MetricsRepo(db);
  const today = m.get(date);
  const prev = m.before(date, BASELINE.windowDays);
  const vitals = (['rhr', 'hrv', 'spo2', 'temp'] as const).map((key): Vital => {
    const value = today?.[key] ?? null;
    const baseline = baselineOf(prev.map((r) => r[key]));
    const half = baseline ? 1.5 * Math.max(baseline.sd, SD_MIN[key]) : 0;
    return {
      key,
      value,
      baseline,
      status: healthStatus(value, baseline, SD_MIN[key]),
      range: baseline ? [baseline.mean - half, baseline.mean + half] : null,
    };
  });
  const outOfRange = vitals.filter((v) => v.status === 'elevated' || v.status === 'low').length;
  return { vitals, allNormal: outOfRange === 0 && vitals.some((v) => v.status === 'within'), outOfRange };
}

export type TrendKey = 'readiness' | 'recovery' | 'sleep_score' | 'strain' | 'hrv' | 'rhr' | 'sleep_min' | 'steps';

export interface Trend {
  points: { date: LocalDate; value: number | null }[];
  avg: number | null;
  prevAvg: number | null;
  /** Relative change vs the previous period of the same length. */
  delta: number | null;
}

export function trendFor(db: SqlDb, key: TrendKey, days: number, today: LocalDate): Trend {
  const m = new MetricsRepo(db);
  const rows = m.range(addDays(today, -(2 * days - 1)), today);
  const byDate = new Map<string, DailyMetricsRow>(rows.map((r) => [r.date, r]));
  const series = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const date = addDays(today, -(from + n - 1 - i));
      const v = byDate.get(date)?.[key] ?? null;
      return { date, value: typeof v === 'number' ? v : null };
    });
  const points = series(0, days);
  const prev = series(days, days);
  const avgOf = (xs: typeof points) => {
    const v = mean(xs.map((p) => p.value).filter((x): x is number => x !== null));
    return v === null ? null : Math.round(v * 10) / 10;
  };
  const avg = avgOf(points);
  const prevAvg = avgOf(prev);
  return { points, avg, prevAvg, delta: avg !== null && prevAvg ? (avg - prevAvg) / prevAvg : null };
}
