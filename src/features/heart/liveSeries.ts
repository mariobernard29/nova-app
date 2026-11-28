/** Pure helpers for a live HR session: rolling window + session stats. No React/RN imports. */

export interface HrPoint {
  t: number; // ms epoch
  bpm: number;
}

export interface LiveStats {
  min: number | null;
  max: number | null;
  avg: number | null;
  count: number;
}

export interface LiveSeries {
  points: HrPoint[];
  sum: number;
  count: number;
  min: number | null;
  max: number | null;
}

export const emptySeries = (): LiveSeries => ({ points: [], sum: 0, count: 0, min: null, max: null });

/** Plausible human HR range; anything outside is a sensor glitch. */
export const isPlausibleBpm = (bpm: number) => bpm >= 30 && bpm <= 230;

/** Adds a reading; keeps `windowMs` of points for the chart, stats cover the whole session. */
export function addPoint(s: LiveSeries, p: HrPoint, windowMs = 5 * 60_000): LiveSeries {
  if (!isPlausibleBpm(p.bpm)) return s;
  const cutoff = p.t - windowMs;
  const points = s.points.filter((x) => x.t > cutoff);
  points.push(p);
  return {
    points,
    sum: s.sum + p.bpm,
    count: s.count + 1,
    min: s.min === null ? p.bpm : Math.min(s.min, p.bpm),
    max: s.max === null ? p.bpm : Math.max(s.max, p.bpm),
  };
}

export const statsOf = (s: LiveSeries): LiveStats => ({
  min: s.min,
  max: s.max,
  avg: s.count ? Math.round(s.sum / s.count) : null,
  count: s.count,
});

/** Gaps longer than `gapMs` between consecutive points (for "sin cortes" diagnostics). */
export function countGaps(points: HrPoint[], gapMs = 5000): number {
  let gaps = 0;
  for (let i = 1; i < points.length; i++) if (points[i].t - points[i - 1].t > gapMs) gaps++;
  return gaps;
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
