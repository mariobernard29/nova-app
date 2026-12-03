/**
 * Score constants (docs/PLAN.md §5). Wellness estimates, not medical diagnoses.
 * Bump ALGO_VERSION whenever a formula or constant changes: daily_metrics stores it.
 */
export const ALGO_VERSION = 3; // v3 (3-dic-2026): step load by hourly volume (real Y25 days are spread-out walking)

export const BASELINE = {
  windowDays: 30,
  minNights: 4,
  /** Floor for the SD so a very stable baseline doesn't explode z-scores. */
  sdMin: { hrv: 5, rhr: 2, temp: 0.15, spo2: 0.5 },
  zClip: 3,
} as const;

export const SLEEP = {
  baseNeedMin: 480,
  /** Extra need from sleep debt: 0.3 × debt of the last 7 nights, capped. */
  debtFactor: 0.3,
  debtExtraMaxMin: 120,
  /** Extra need per Strain point above 10 the day before. */
  strainExtraPerPoint: 6,
  consistencyNights: 7,
  consistencyFactor: 1.1,
  /** Used when there are fewer than 3 nights to measure consistency. */
  defaultConsistency: 70,
  restorativeTarget: 0.4, // deep + REM ≥ 40 % of sleep scores full marks
  weights: { performance: 0.5, efficiency: 0.2, consistency: 0.15, restorative: 0.15 },
} as const;

export const RECOVERY = {
  weights: { hrv: 0.55, rhr: 0.3, temp: 0.15 },
  slope: 1.6,
  offset: 0.6, // ≈ 65 % with everything at baseline
  zones: { high: 67, medium: 34 },
} as const;

export const READINESS = {
  weights: { recovery: 0.6, sleep: 0.3, load: 0.1 },
  atlDays: 7,
  ctlDays: 28,
  penalty: 10,
  spo2Low: 92,
  tempDevHigh: 0.6,
  labels: { optimal: 85, good: 70, fair: 50 },
} as const;

export const STRAIN = {
  /** Used until the profile (onboarding, M5) provides the real age. */
  defaultAge: 30,
  defaultRestingHr: 60,
  tau: 260, // Strain 10 ≈ TRIMP 170, 14 ≈ 285, 18 ≈ 505
  max: 21,
  /** Lower bounds of %HRR zones and their TRIMP weights (Edwards). */
  zones: [
    { from: 0.9, weight: 5 },
    { from: 0.8, weight: 4 },
    { from: 0.7, weight: 3 },
    { from: 0.6, weight: 2 },
    { from: 0.5, weight: 1 },
  ],
  /**
   * Step load by volume: (steps in the hour − floor) / stepsPerTrimp, capped per hour.
   * Calibrated on real Y25 days (M0 fixture: 13.5k steps, no hour above 1,600) → Strain ≈ 7–8.
   */
  stepsHourFloor: 100,
  stepsPerTrimp: 100,
  stepsMaxTrimpPerHour: 180, // a Z3 hour
  levels: { moderate: 10, high: 14, allOut: 18 },
} as const;

export const HEALTH = {
  rangeSd: 1.5,
} as const;
