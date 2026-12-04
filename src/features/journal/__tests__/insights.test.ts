import { describe, expect, it } from 'vitest';

import type { JournalEntry } from '@/db/journalRepo';
import type { DailyMetricsRow } from '@/db/metricsRepo';
import { addDays } from '@/lib/dates';

import { habitImpacts } from '../insights';

const day = (i: number) => addDays('2026-11-01', i);
const entry = (i: number, habits: JournalEntry['habits']): JournalEntry => ({
  date: day(i),
  mood: 3,
  notes: '',
  habits,
  updatedAt: 0,
});
const rec = (i: number, recovery: number) => ({ date: day(i), recovery }) as DailyMetricsRow;

describe('habit impact', () => {
  it('compares next-day recovery with vs without the habit', () => {
    // Alcohol on days 0 and 2 → recovery 50 next day; no alcohol on 4 and 6 → 80.
    const entries = [entry(0, ['alcohol']), entry(2, ['alcohol']), entry(4, ['meditation']), entry(6, ['meditation'])];
    const metrics = [rec(1, 50), rec(3, 50), rec(5, 80), rec(7, 80)];
    const r = habitImpacts(entries, metrics);
    const alcohol = r.find((x) => x.key === 'alcohol')!;
    expect(alcohol.deltaPct).toBe(-37); // (50 − 80) / 80 = −37.5 → −37
    expect(r.find((x) => x.key === 'meditation')!.deltaPct).toBe(60); // (80 − 50) / 50
    expect(r[0].key).toBe('meditation'); // sorted by size of the effect
  });

  it('needs at least two days with and without', () => {
    const r = habitImpacts([entry(0, ['alcohol']), entry(2, []), entry(4, [])], [rec(1, 40), rec(3, 70), rec(5, 70)]);
    expect(r).toEqual([]);
  });
});
