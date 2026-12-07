import { describe, expect, it } from 'vitest';

import { todaySteps } from '../liveActivityStore';

const now = new Date(2026, 11, 7, 15, 0);
const live = { date: '2026-12-07', steps: 5200, kcal: 210, distanceM: 3600, at: now.getTime() };

describe('todaySteps', () => {
  it('uses the fresher live count when it is ahead of the hourly history', () => {
    expect(todaySteps(4800, live, now)).toBe(5200);
    expect(todaySteps(5600, live, now)).toBe(5600);
    expect(todaySteps(null, live, now)).toBe(5200);
  });
  it('ignores a live count from another day', () => {
    expect(todaySteps(100, { ...live, date: '2026-12-06' }, now)).toBe(100);
    expect(todaySteps(undefined, null, now)).toBe(0);
  });
});
