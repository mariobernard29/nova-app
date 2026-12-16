import { MetricsRepo, type DailyMetricsRow } from '@/db/metricsRepo';
import type { SqlDb } from '@/db/sql';
import { addDays, localTimeMs, type LocalDate } from '@/lib/dates';

/** The last 7 local days (oldest first), with their metrics row if any. */
export function weekOf(
  db: SqlDb,
  today: LocalDate,
): { date: LocalDate; label: string; detail: string; row: DailyMetricsRow | null }[] {
  const rows = new Map(new MetricsRepo(db).range(addDays(today, -6), today).map((r) => [r.date, r]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const label = new Date(localTimeMs(date)).toLocaleDateString('es', { weekday: 'narrow' }).toUpperCase();
    const detail =
      date === today ? 'Hoy' : new Date(localTimeMs(date)).toLocaleDateString('es', { weekday: 'long', day: 'numeric' });
    return { date, label, detail, row: rows.get(date) ?? null };
  });
}

/**
 * The day whose night-based scores (Readiness, Recovery, Sleep, vitals) the app should show now:
 * today once tonight's sleep is synced, otherwise the most recent day with a scored night (e.g. at 1 a.m.).
 */
export function nightDateFor(db: SqlDb, today: LocalDate): LocalDate {
  const m = new MetricsRepo(db);
  if (m.get(today)?.sleep_score != null) return today;
  const y = addDays(today, -1);
  return m.get(y)?.sleep_score != null ? y : today;
}
