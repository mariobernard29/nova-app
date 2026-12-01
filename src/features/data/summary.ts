/** Read models for the "Tus datos" screen, built from the local DB. Pure TS (testable with node:sqlite). */
import type { HealthRepo, SleepNight, SleepStageName, SyncLogRow } from '@/db/healthRepo';
import { MetricsRepo, type DailyMetricsRow } from '@/db/metricsRepo';
import { addDays, localDateOf, localTimeMs, toSec, type LocalDate } from '@/lib/dates';

export interface DaySummary {
  date: LocalDate;
  steps: number;
  kcal: number;
  distanceM: number;
  hrSamples: number;
  sleepMin: number | null;
}

export interface SleepSummary {
  nightOf: LocalDate;
  startTs: number;
  endTs: number;
  asleepMin: number;
  inBedMin: number;
  efficiency: number;
  byStage: Record<SleepStageName, number>;
  segments: SleepNight['segments'];
}

export interface HealthSummary {
  today: DaySummary;
  hrToday: { ts: number; bpm: number }[];
  hrStats: { min: number; avg: number; max: number } | null;
  lastNight: SleepSummary | null;
  vitals: {
    spo2: number | null; // mean of hourly (min+max)/2 during last night
    hrv: number | null; // mean during last night (ms)
    temperature: number | null; // latest reading (°C)
    stress: number | null; // latest today
  };
  week: DaySummary[];
  logs: SyncLogRow[];
  coverage: ReturnType<HealthRepo['coverage']>;
  /** Last 7 days of scores, oldest first (M4). */
  scores: DailyMetricsRow[];
  /** Nights with HRV + RHR so far (4 are needed before Recovery/Readiness). */
  calibrationNights: number;
}

const day = (date: LocalDate) => [toSec(localTimeMs(date)), toSec(localTimeMs(addDays(date, 1)))] as const;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function sleepSummary(n: SleepNight): SleepSummary {
  const byStage: Record<SleepStageName, number> = { awake: 0, rem: 0, light: 0, deep: 0, unknown: 0 };
  for (const s of n.segments) byStage[s.stage] += s.minutes;
  const inBedMin = Math.round((n.endTs - n.startTs) / 60);
  const asleepMin = byStage.light + byStage.deep + byStage.rem + byStage.unknown;
  return {
    nightOf: n.nightOf,
    startTs: n.startTs,
    endTs: n.endTs,
    asleepMin,
    inBedMin,
    efficiency: inBedMin ? asleepMin / inBedMin : 0,
    byStage,
    segments: n.segments,
  };
}

function daySummary(repo: HealthRepo, date: LocalDate, deviceId: string | null): DaySummary {
  const [a, b] = day(date);
  const t = repo.activityTotals(a, b);
  const night = deviceId ? repo.sleepNight(deviceId, date) : null;
  return {
    date,
    steps: t.steps ?? 0,
    kcal: Math.round(t.kcal ?? 0),
    distanceM: t.distance_m ?? 0,
    hrSamples: repo.hrBetween(a, b).length,
    sleepMin: night ? sleepSummary(night).asleepMin : null,
  };
}

export function buildSummary(repo: HealthRepo, now = new Date()): HealthSummary {
  const today = localDateOf(now);
  const [a, b] = day(today);
  const latest = repo.latestNight();
  const deviceId = latest?.deviceId ?? null;
  const lastNight = latest ? sleepSummary(latest) : null;

  const hrToday = repo.hrBetween(a, b);
  const bpms = hrToday.map((x) => x.bpm);
  const nightRange = lastNight ? ([lastNight.startTs, lastNight.endTs] as const) : null;

  const spo2 = nightRange ? repo.spo2Between(nightRange[0], nightRange[1]).map((x) => (x.min + x.max) / 2) : [];
  const hrv = nightRange ? repo.seriesBetween('hrv_samples', nightRange[0], nightRange[1]).map((x) => x.value) : [];
  const temps = repo.seriesBetween('temp_samples', a - 86_400, b);
  const stress = repo.seriesBetween('stress_samples', a, b);

  return {
    today: daySummary(repo, today, deviceId),
    hrToday,
    hrStats: bpms.length ? { min: Math.min(...bpms), avg: Math.round(mean(bpms)!), max: Math.max(...bpms) } : null,
    lastNight,
    vitals: {
      spo2: spo2.length ? Math.round(mean(spo2)!) : null,
      hrv: hrv.length ? Math.round(mean(hrv)!) : null,
      temperature: temps.at(-1)?.value ?? null,
      stress: stress.at(-1)?.value ?? null,
    },
    week: Array.from({ length: 7 }, (_, i) => daySummary(repo, addDays(today, -i), deviceId)),
    logs: repo.recentLogs(8),
    coverage: repo.coverage(),
    ...scoresOf(repo, today),
  };
}

function scoresOf(repo: HealthRepo, today: LocalDate) {
  const m = new MetricsRepo(repo.db);
  const scores = m.range(addDays(today, -6), today);
  const calibrationNights = repo.db.all<{ n: number }>(
    'SELECT COUNT(*) AS n FROM daily_metrics WHERE hrv IS NOT NULL AND rhr IS NOT NULL AND date < ?',
    [today],
  )[0].n;
  return { scores, calibrationNights };
}
