import { describe, expect, it } from 'vitest';

import { addPoint, countGaps, emptySeries, formatDuration, statsOf } from '../liveSeries';

describe('live HR series', () => {
  it('tracks session stats and drops implausible readings', () => {
    let s = emptySeries();
    for (const [t, bpm] of [
      [0, 70],
      [1000, 0],
      [2000, 250],
      [3000, 80],
      [4000, 60],
    ])
      s = addPoint(s, { t, bpm });
    expect(statsOf(s)).toEqual({ min: 60, max: 80, avg: 70, count: 3 });
  });

  it('keeps only the chart window but stats for the whole session', () => {
    let s = emptySeries();
    for (let i = 0; i < 400; i++) s = addPoint(s, { t: i * 1000, bpm: 60 + (i % 10) });
    expect(s.points.length).toBe(300);
    expect(s.points[0].t).toBe(100_000);
    expect(statsOf(s).count).toBe(400);
  });

  it('counts gaps and formats durations', () => {
    const pts = [0, 1000, 2000, 9000, 10000, 20000].map((t) => ({ t, bpm: 70 }));
    expect(countGaps(pts)).toBe(2);
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(305_400)).toBe('5:05');
  });
});
