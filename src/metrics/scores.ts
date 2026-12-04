/**
 * Score formulas v1 (docs/PLAN.md §5). Pure functions over plain numbers: no DB, no RN.
 */
import { baselineOf, clamp, mean, sd, zScore, type Baseline } from './baseline';
import { BASELINE, HEALTH, READINESS, RECOVERY, SLEEP, STRAIN } from './config';

// ---------------------------------------------------------------- nightly inputs

export interface NightSegment {
  startTs: number;
  minutes: number;
  stage: 'light' | 'deep' | 'rem' | 'awake' | 'unknown';
}

export interface NightInputs {
  hrv: number | null; // mean of HRV samples during sleep (ms)
  rhr: number | null; // min of the 30-min moving average of HR during sleep
  temp: number | null; // mean night temperature (°C)
  spo2: number | null; // mean of hourly (min+max)/2 during sleep
}

/** RHR = lowest 30-min moving average of the (5-min) HR samples during sleep. */
export function restingHr(hrDuringSleep: { ts: number; bpm: number }[], windowSec = 1800): number | null {
  if (hrDuringSleep.length === 0) return null;
  const xs = [...hrDuringSleep].sort((a, b) => a.ts - b.ts);
  let best: number | null = null;
  for (let i = 0; i < xs.length; i++) {
    const win = xs.filter((x) => x.ts >= xs[i].ts && x.ts < xs[i].ts + windowSec).map((x) => x.bpm);
    if (win.length < 3 && xs.length >= 3) continue; // need a real window when there is enough data
    const m = mean(win)!;
    if (best === null || m < best) best = m;
  }
  return best === null ? Math.min(...xs.map((x) => x.bpm)) : Math.round(best * 10) / 10;
}

// ---------------------------------------------------------------- sleep

export interface SleepNightLite {
  startTs: number;
  endTs: number;
  segments: NightSegment[];
}

export interface SleepResult {
  durationMin: number; // asleep (not awake)
  inBedMin: number;
  efficiency: number; // 0-1
  latencyMin: number;
  deepMin: number;
  remMin: number;
  consistency: number | null; // 0-100, null with < 3 nights
  needMin: number;
  performance: number; // 0-1
  score: number; // 0-100
}

/** Sleep midpoint in minutes from noon (so nights don't wrap around midnight). */
export function midpointFromNoon(
  n: { startTs: number; endTs: number },
  tzOffsetMin = new Date(n.startTs * 1000).getTimezoneOffset(),
): number {
  const mid = (n.startTs + n.endTs) / 2 / 60 - tzOffsetMin; // local minutes since epoch
  return (((mid - 720) % 1440) + 1440) % 1440;
}

export function sleepNeed(debtMin: number, strainYesterday: number | null, baseNeedMin: number = SLEEP.baseNeedMin): number {
  const debtExtra = Math.min(SLEEP.debtExtraMaxMin, SLEEP.debtFactor * Math.max(0, debtMin));
  const strainExtra = SLEEP.strainExtraPerPoint * Math.max(0, (strainYesterday ?? 0) - 10);
  return Math.round(baseNeedMin + debtExtra + strainExtra);
}

/**
 * @param night         tonight's session (night ending this morning)
 * @param previous      previous nights (most recent first), for consistency and sleep debt
 * @param strainYesterday Strain of the day before (raises the need)
 */
export function sleepScore(
  night: SleepNightLite,
  previous: SleepNightLite[],
  strainYesterday: number | null,
  baseNeedMin: number = SLEEP.baseNeedMin,
): SleepResult {
  const by = { light: 0, deep: 0, rem: 0, awake: 0, unknown: 0 };
  for (const s of night.segments) by[s.stage] += s.minutes;
  const durationMin = by.light + by.deep + by.rem + by.unknown;
  const inBedMin = Math.max(1, Math.round((night.endTs - night.startTs) / 60));
  const efficiency = clamp(durationMin / inBedMin, 0, 1);
  const first = [...night.segments].sort((a, b) => a.startTs - b.startTs)[0];
  const latencyMin = first?.stage === 'awake' ? first.minutes : 0;

  const recent = [night, ...previous.slice(0, SLEEP.consistencyNights - 1)];
  const midSd = recent.length >= 3 ? sd(recent.map((n) => midpointFromNoon(n))) : null;
  const consistency = midSd === null ? null : clamp(100 - Math.min(100, midSd * SLEEP.consistencyFactor), 0, 100);

  const asleep = (n: SleepNightLite) => n.segments.filter((s) => s.stage !== 'awake').reduce((a, s) => a + s.minutes, 0);
  const debtMin = previous.slice(0, 7).reduce((a, n) => a + Math.max(0, baseNeedMin - asleep(n)), 0);
  const needMin = sleepNeed(debtMin, strainYesterday, baseNeedMin);
  const performance = clamp(durationMin / needMin, 0, 1);
  const restorative = durationMin ? clamp((by.deep + by.rem) / (SLEEP.restorativeTarget * durationMin), 0, 1) : 0;

  const w = SLEEP.weights;
  const score = Math.round(
    100 *
      (w.performance * performance +
        w.efficiency * efficiency +
        w.consistency * ((consistency ?? SLEEP.defaultConsistency) / 100) +
        w.restorative * restorative),
  );
  return {
    durationMin,
    inBedMin,
    efficiency,
    latencyMin,
    deepMin: by.deep,
    remMin: by.rem,
    consistency,
    needMin,
    performance,
    score,
  };
}

// ---------------------------------------------------------------- recovery

export interface Baselines {
  hrv: Baseline | null;
  rhr: Baseline | null;
  temp: Baseline | null;
  spo2: Baseline | null;
}

export function baselinesFrom(previousNights: NightInputs[]): Baselines {
  const nights = previousNights.slice(0, BASELINE.windowDays);
  return {
    hrv: baselineOf(nights.map((n) => n.hrv)),
    rhr: baselineOf(nights.map((n) => n.rhr)),
    temp: baselineOf(nights.map((n) => n.temp)),
    spo2: baselineOf(nights.map((n) => n.spo2)),
  };
}

export interface RecoveryResult {
  score: number; // 0-100
  zone: 'high' | 'medium' | 'low';
  z: { hrv: number; rhr: number; temp: number };
}

/** null while calibrating (needs HRV and RHR baselines) or without tonight's HRV/RHR. */
export function recoveryScore(night: NightInputs, b: Baselines): RecoveryResult | null {
  if (night.hrv === null || night.rhr === null || !b.hrv || !b.rhr) return null;
  const z = {
    hrv: zScore(night.hrv, b.hrv, BASELINE.sdMin.hrv),
    rhr: zScore(night.rhr, b.rhr, BASELINE.sdMin.rhr),
    temp: night.temp !== null && b.temp ? zScore(night.temp, b.temp, BASELINE.sdMin.temp) : 0,
  };
  const w = RECOVERY.weights;
  const c = w.hrv * z.hrv - w.rhr * z.rhr - w.temp * Math.abs(z.temp);
  const score = Math.round(100 / (1 + Math.exp(-RECOVERY.slope * c - RECOVERY.offset)));
  const zone = score >= RECOVERY.zones.high ? 'high' : score >= RECOVERY.zones.medium ? 'medium' : 'low';
  return { score, zone, z };
}

// ---------------------------------------------------------------- strain

export interface StrainInputs {
  hr: { ts: number; bpm: number }[]; // day samples (5-min history and/or live)
  /** Hourly steps for hours without enough HR. */
  hourlySteps: { hourStartTs: number; steps: number }[];
  age?: number;
  maxHr?: number;
  restingHr?: number | null;
}

export interface StrainResult {
  score: number; // 0-21, one decimal
  trimp: number;
  level: 'light' | 'moderate' | 'high' | 'all_out';
  minutesByZone: [number, number, number, number, number];
}

export function zoneWeight(hrrFraction: number): number {
  for (const z of STRAIN.zones) if (hrrFraction >= z.from) return z.weight;
  return 0;
}

export function strainFromTrimp(trimp: number): number {
  return Math.round(STRAIN.max * (1 - Math.exp(-Math.max(0, trimp) / STRAIN.tau)) * 10) / 10;
}

export function strainLevel(score: number): StrainResult['level'] {
  const l = STRAIN.levels;
  return score >= l.allOut ? 'all_out' : score >= l.high ? 'high' : score >= l.moderate ? 'moderate' : 'light';
}

export function strainScore(i: StrainInputs): StrainResult {
  const maxHr = i.maxHr ?? 208 - 0.7 * (i.age ?? STRAIN.defaultAge);
  const rest = i.restingHr ?? STRAIN.defaultRestingHr;
  const span = Math.max(20, maxHr - rest);
  const sorted = [...i.hr].sort((a, b) => a.ts - b.ts);

  // Each sample represents the time until the next one (5 min for history, ~1 s live), capped at 5 min.
  const minutesByZone: StrainResult['minutesByZone'] = [0, 0, 0, 0, 0];
  const hrTrimpByHour = new Map<number, number>();
  sorted.forEach((s, k) => {
    const next = sorted[k + 1]?.ts ?? s.ts + 300;
    const minutes = Math.min(300, Math.max(1, next - s.ts)) / 60;
    const w = zoneWeight((s.bpm - rest) / span);
    const hour = Math.floor(s.ts / 3600);
    hrTrimpByHour.set(hour, (hrTrimpByHour.get(hour) ?? 0) + w * minutes);
    if (w > 0) minutesByZone[w - 1] += minutes;
  });

  // Steps: with HR only every 5 min, walking rarely reaches the HR zones, so each hour takes the
  // larger of its HR load and its step-volume load (v3).
  const stepsTrimpByHour = new Map<number, number>();
  for (const h of i.hourlySteps) {
    const load = clamp((h.steps - STRAIN.stepsHourFloor) / STRAIN.stepsPerTrimp, 0, STRAIN.stepsMaxTrimpPerHour);
    const hour = Math.floor(h.hourStartTs / 3600);
    stepsTrimpByHour.set(hour, (stepsTrimpByHour.get(hour) ?? 0) + load);
  }
  let trimp = 0;
  for (const hour of new Set([...hrTrimpByHour.keys(), ...stepsTrimpByHour.keys()]))
    trimp += Math.max(hrTrimpByHour.get(hour) ?? 0, stepsTrimpByHour.get(hour) ?? 0);

  const score = strainFromTrimp(trimp);
  return {
    score,
    trimp: Math.round(trimp),
    level: strainLevel(score),
    minutesByZone: minutesByZone.map(Math.round) as StrainResult['minutesByZone'],
  };
}

/** Tanaka max HR estimate (or the measured one). */
export function maxHrFor(age?: number, measured?: number): number {
  return measured ?? 208 - 0.7 * (age ?? STRAIN.defaultAge);
}

/**
 * Display-only time in zones by % of max HR (the convention wearables show):
 * index 0 = below 50 %, 1..5 = zones 50–60, 60–70, 70–80, 80–90, ≥90 %. Minutes, unrounded.
 * Strain itself keeps using %HRR (Edwards TRIMP).
 */
export function minutesByMaxHrZone(hr: { ts: number; bpm: number }[], maxHr: number): number[] {
  const out = [0, 0, 0, 0, 0, 0];
  const sorted = [...hr].sort((a, b) => a.ts - b.ts);
  sorted.forEach((s, k) => {
    const next = sorted[k + 1]?.ts ?? s.ts + 300;
    const minutes = Math.min(300, Math.max(1, next - s.ts)) / 60;
    const f = s.bpm / maxHr;
    const zone = f < 0.5 ? 0 : Math.min(5, Math.floor((f - 0.5) * 10) + 1);
    out[zone] += minutes;
  });
  return out;
}

// ---------------------------------------------------------------- readiness

export interface ReadinessResult {
  score: number;
  label: 'optimal' | 'good' | 'fair' | 'attention';
  load: number; // 0-100
  penalized: boolean;
}

/** Training load from acute (7 d) vs chronic (28 d) mean Strain; 50 when they match. */
export function trainingLoad(strainHistory: (number | null)[]): number {
  const xs = strainHistory.filter((v): v is number => v !== null);
  const atl = mean(xs.slice(0, READINESS.atlDays));
  const ctl = mean(xs.slice(0, READINESS.ctlDays));
  if (atl === null || ctl === null || ctl <= 0) return 50;
  return Math.round(100 * clamp(atl / ctl - 0.5, 0, 1));
}

export function readinessScore(
  recovery: number,
  sleep: number,
  load: number,
  flags: { spo2: number | null; tempDev: number | null },
): ReadinessResult {
  const w = READINESS.weights;
  const penalized =
    (flags.spo2 !== null && flags.spo2 < READINESS.spo2Low) ||
    (flags.tempDev !== null && Math.abs(flags.tempDev) > READINESS.tempDevHigh);
  const score = clamp(
    Math.round(w.recovery * recovery + w.sleep * sleep + w.load * (100 - load) - (penalized ? READINESS.penalty : 0)),
    0,
    100,
  );
  const l = READINESS.labels;
  const label = score >= l.optimal ? 'optimal' : score >= l.good ? 'good' : score >= l.fair ? 'fair' : 'attention';
  return { score, label, load, penalized };
}

// ---------------------------------------------------------------- health monitor

export type HealthStatus = 'within' | 'elevated' | 'low' | 'calibrating' | 'no_data';

export function healthStatus(value: number | null, b: Baseline | null, sdMin: number): HealthStatus {
  if (value === null) return 'no_data';
  if (!b) return 'calibrating';
  const half = HEALTH.rangeSd * Math.max(b.sd, sdMin);
  return value > b.mean + half ? 'elevated' : value < b.mean - half ? 'low' : 'within';
}
