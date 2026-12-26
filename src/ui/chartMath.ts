/** Pure geometry for the SVG charts (no React imports, unit-tested). */

export interface Pt {
  x: number;
  y: number;
}

/**
 * Smooth path through the points with monotone cubic segments (Fritsch–Carlson): it never overshoots,
 * so the curve does not invent peaks or dips between readings.
 */
export function smoothPath(p: Pt[]): string {
  if (p.length === 0) return '';
  const f = (n: number) => Math.round(n * 100) / 100;
  let d = `M ${f(p[0].x)} ${f(p[0].y)}`;
  const n = p.length;
  if (n === 1) return d;
  if (n === 2) return `${d} L ${f(p[1].x)} ${f(p[1].y)}`;
  const dx = p.slice(1).map((q, i) => q.x - p[i].x || 1e-6);
  const slope = p.slice(1).map((q, i) => (q.y - p[i].y) / dx[i]);
  const m = p.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    if (slope[i - 1] * slope[i] <= 0) return 0;
    const w1 = 2 * dx[i] + dx[i - 1];
    const w2 = dx[i] + 2 * dx[i - 1];
    return (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
  });
  // End tangents are limited too, so the first and last segments stay monotone.
  for (const [i, s] of [
    [0, slope[0]],
    [n - 1, slope[n - 2]],
  ] as const) {
    if (Math.abs(m[i]) > 3 * Math.abs(s)) m[i] = 3 * s;
  }
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C ${f(p[i].x + h)} ${f(p[i].y + m[i] * h)} ${f(p[i + 1].x - h)} ${f(p[i + 1].y - m[i + 1] * h)} ${f(p[i + 1].x)} ${f(p[i + 1].y)}`;
  }
  return d;
}

/** Splits sorted points wherever the x distance is larger than `maxGap`, so missing data stays empty. */
export function splitRuns<T extends { x: number }>(points: T[], maxGap: number): T[][] {
  const runs: T[][] = [];
  for (const p of points) {
    const run = runs.at(-1);
    if (run && p.x - run.at(-1)!.x <= maxGap) run.push(p);
    else runs.push([p]);
  }
  return runs;
}

/** Up to ~`count` round values inside [lo, hi]. `steps` overrides the 1-2-5 series (e.g. minutes: 30, 60, 120). */
export function niceTicks(lo: number, hi: number, count = 3, steps?: number[]): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const pow = 10 ** Math.floor(Math.log10(span / count));
  const options = steps ?? [1, 2, 5, 10, 20].map((k) => k * pow);
  const step = options.find((s) => span / s <= count) ?? options.at(-1)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** Ticks from zero up to the first round value that covers `max`, so the tallest bar always fits under the top line. */
export function zeroTicks(max: number, count = 3, steps?: number[]): number[] {
  const top = max > 0 ? max : 1;
  const pow = 10 ** Math.floor(Math.log10(top / count));
  const options = steps ?? [1, 2, 5, 10, 20].map((k) => k * pow);
  const step = options.find((s) => Math.ceil(top / s - 1e-9) <= count) ?? options.at(-1)!;
  const n = Math.ceil(top / step - 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * step * 1e6) / 1e6);
}

/** Averages readings into fixed time slots: calmer line for small previews. Empty slots stay empty. */
export function bucketMean(points: Pt[], size: number): Pt[] {
  const out: { key: number; x: number; y: number; n: number }[] = [];
  for (const p of points) {
    const key = Math.floor(p.x / size);
    const b = out.at(-1);
    if (b?.key === key) {
      b.x += p.x;
      b.y += p.y;
      b.n++;
    } else out.push({ key, x: p.x, y: p.y, n: 1 });
  }
  return out.map((b) => ({ x: b.x / b.n, y: b.y / b.n }));
}

/** Index of the point whose x is closest to `x`. */
export function nearest(points: { x: number }[], x: number): number {
  let best = 0;
  for (let i = 1; i < points.length; i++) if (Math.abs(points[i].x - x) < Math.abs(points[best].x - x)) best = i;
  return best;
}
