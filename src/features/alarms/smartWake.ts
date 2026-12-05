/**
 * Smart wake-up (pure; unit-tested): inside the wake window, ring as soon as the user looks like they
 * are in light sleep (or awake) instead of deep sleep. Signals available in real time from the band:
 *   - movement: steps counted since the previous check,
 *   - heart rate: ~45 s of live HR vs tonight's sleeping baseline (HR rises and gets more variable in
 *     light/REM sleep and drops lowest and steadiest in deep sleep),
 *   - the band's own stage for "now", when its sleep record already covers the current time.
 */
export type StageNow = 'light' | 'deep' | 'rem' | 'awake' | null;

export interface WakeSignals {
  /** Live HR readings (bpm > 0) from the last check. */
  liveBpm: number[];
  /** Tonight's sleeping baseline (lowest 30-min average), or null if unknown. */
  baselineBpm: number | null;
  /** Steps counted since the last check. */
  stepsDelta: number;
  stageNow?: StageNow;
}

export const SMART = {
  /** Steps that mean the user is moving (turning over in bed does not count steps). */
  movingSteps: 8,
  /** HR above the baseline by this fraction (or `minRiseBpm`) reads as light sleep. */
  riseFraction: 0.1,
  minRiseBpm: 5,
  /** Standard deviation (bpm) of the live window that reads as restless/light. */
  restlessSd: 4,
  minSamples: 15,
} as const;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

export function lightPhaseReason(s: WakeSignals): 'stage' | 'moving' | 'hr_rise' | 'restless' | null {
  if (s.stageNow === 'light' || s.stageNow === 'awake') return 'stage';
  if (s.stepsDelta >= SMART.movingSteps) return 'moving';
  const hr = s.liveBpm.filter((b) => b > 30 && b < 220);
  if (hr.length < SMART.minSamples) return null;
  if (s.stageNow === 'deep') return null; // trust the band when it says deep
  if (s.baselineBpm !== null) {
    const rise = Math.max(SMART.minRiseBpm, s.baselineBpm * SMART.riseFraction);
    if (mean(hr) >= s.baselineBpm + rise) return 'hr_rise';
  }
  if (sd(hr) >= SMART.restlessSd) return 'restless';
  return null;
}

/** Lowest rolling average of `windowSamples` consecutive readings (5-min history → 6 = 30 min). */
export function sleepingBaseline(bpm: number[], windowSamples = 6): number | null {
  const xs = bpm.filter((b) => b > 30);
  if (xs.length < windowSamples) return null;
  let best = Infinity;
  for (let i = 0; i + windowSamples <= xs.length; i++) best = Math.min(best, mean(xs.slice(i, i + windowSamples)));
  return Math.round(best);
}
