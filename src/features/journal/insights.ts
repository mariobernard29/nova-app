/** Habit impact: next-day Recovery on days with a habit vs without (pure; unit-tested). */
import type { DailyMetricsRow } from '@/db/metricsRepo';
import { HABITS, type HabitKey, type JournalEntry } from '@/db/journalRepo';
import { addDays } from '@/lib/dates';

export interface HabitImpact {
  key: HabitKey;
  label: string;
  /** Relative change of next-day Recovery, in % (positive = better). */
  deltaPct: number;
  withDays: number;
  withoutDays: number;
}

export const MIN_DAYS_EACH = 2;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function habitImpacts(entries: JournalEntry[], metrics: DailyMetricsRow[]): HabitImpact[] {
  const recoveryOn = new Map(metrics.filter((m) => m.recovery !== null).map((m) => [m.date, m.recovery as number]));
  // Only days the user actually journaled count (both "with" and "without").
  const logged = entries.filter((e) => e.mood !== null || e.habits.length > 0 || e.notes);
  const out: HabitImpact[] = [];
  for (const h of HABITS) {
    const withR: number[] = [];
    const withoutR: number[] = [];
    for (const e of logged) {
      const r = recoveryOn.get(addDays(e.date, 1)); // a habit shows up in the next night's recovery
      if (r === undefined) continue;
      (e.habits.includes(h.key) ? withR : withoutR).push(r);
    }
    if (withR.length < MIN_DAYS_EACH || withoutR.length < MIN_DAYS_EACH) continue;
    const base = mean(withoutR);
    if (base <= 0) continue;
    out.push({
      key: h.key,
      label: h.label,
      deltaPct: Math.round(((mean(withR) - base) / base) * 100),
      withDays: withR.length,
      withoutDays: withoutR.length,
    });
  }
  return out.sort((a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct));
}
