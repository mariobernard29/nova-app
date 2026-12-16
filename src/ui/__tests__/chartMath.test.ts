import { describe, expect, it } from 'vitest';

import { color, ramp, setScheme } from '@/theme/tokens';

import { nearest, niceTicks, smoothPath, splitRuns } from '../chartMath';

describe('smoothPath', () => {
  it('handles 0, 1 and 2 points', () => {
    expect(smoothPath([])).toBe('');
    expect(smoothPath([{ x: 1, y: 2 }])).toBe('M 1 2');
    expect(smoothPath([{ x: 0, y: 0 }, { x: 10, y: 5 }])).toBe('M 0 0 L 10 5'); // prettier-ignore
  });

  it('never leaves the range of the data', () => {
    const pts = [50, 50, 180, 60, 61, 20, 20].map((y, i) => ({ x: i * 10, y }));
    const nums = smoothPath(pts)
      .match(/-?[\d.]+/g)!
      .map(Number);
    const ys = nums.filter((_, i) => i % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...ys)).toBeLessThanOrEqual(180);
  });
});

it('splitRuns leaves gaps where data is missing', () => {
  const xs = [0, 1, 2, 6, 7].map((x) => ({ x }));
  expect(splitRuns(xs, 1).map((r) => r.length)).toEqual([3, 2]);
});

describe('niceTicks', () => {
  it('gives round values inside the domain', () => {
    expect(niceTicks(47, 133)).toEqual([50, 100]);
    expect(niceTicks(0, 100, 4)).toEqual([0, 50, 100]);
    expect(niceTicks(350, 530, 3, [30, 60, 120])).toEqual([360, 420, 480]);
  });
  it('survives a flat domain', () => expect(niceTicks(5, 5)).toEqual([5]));
});

it('nearest picks the closest point', () => {
  expect(nearest([{ x: 0 }, { x: 10 }, { x: 30 }], 18)).toBe(1);
});

it('ramp returns valid hex for every metric color in both themes', () => {
  for (const scheme of ['dark', 'light'] as const) {
    setScheme(scheme);
    for (const c of Object.values(color.accent)) for (const stop of ramp(c)) expect(stop).toMatch(/^#[0-9a-f]{6}$/i);
  }
  setScheme('dark');
  expect(ramp('rgba(0,0,0,0.5)')).toEqual(['rgba(0,0,0,0.5)', 'rgba(0,0,0,0.5)']);
});
