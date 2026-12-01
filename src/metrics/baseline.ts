import { BASELINE } from './config';

export interface Baseline {
  mean: number;
  sd: number;
  n: number;
}

/** Mean/SD of the previous nights' values (the caller excludes today); null while calibrating. */
export function baselineOf(values: (number | null | undefined)[], minN: number = BASELINE.minNights): Baseline | null {
  const xs = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (xs.length < minN) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, xs.length - 1));
  return { mean, sd, n: xs.length };
}

/** z = clip((x − μ) / max(σ, σmin), ±3). */
export function zScore(x: number, b: Baseline, sdMin: number): number {
  const z = (x - b.mean) / Math.max(b.sd, sdMin);
  return Math.max(-BASELINE.zClip, Math.min(BASELINE.zClip, z));
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function sd(xs: number[]): number | null {
  if (xs.length < 2) return null;
  const m = mean(xs)!;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
