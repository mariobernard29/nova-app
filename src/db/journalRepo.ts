import type { LocalDate } from '@/lib/dates';

import { first, type SqlDb } from './sql';

export const HABITS = [
  { key: 'alcohol', label: 'Alcohol' },
  { key: 'late_caffeine', label: 'Cafeína tarde' },
  { key: 'late_meal', label: 'Cena tardía' },
  { key: 'screens', label: 'Pantallas antes de dormir' },
  { key: 'meditation', label: 'Meditación' },
  { key: 'workout', label: 'Entrené' },
  { key: 'stress', label: 'Día estresante' },
  { key: 'sick', label: 'Me sentí enfermo' },
] as const;
export type HabitKey = (typeof HABITS)[number]['key'];

export interface JournalEntry {
  date: LocalDate;
  mood: 1 | 2 | 3 | 4 | null; // tired · normal · good · great
  notes: string;
  habits: HabitKey[];
  updatedAt: number;
}

export class JournalRepo {
  constructor(readonly db: SqlDb) {}

  get(date: LocalDate): JournalEntry | null {
    const r = first<{ date: string; mood: number | null; notes: string | null; habits: string | null; updated_at: number }>(
      this.db,
      'SELECT * FROM journal_entries WHERE date = ?',
      [date],
    );
    if (!r) return null;
    return {
      date: r.date,
      mood: (r.mood as JournalEntry['mood']) ?? null,
      notes: r.notes ?? '',
      habits: r.habits ? (JSON.parse(r.habits) as HabitKey[]) : [],
      updatedAt: r.updated_at,
    };
  }

  save(e: Omit<JournalEntry, 'updatedAt'>, now = Date.now()) {
    this.db.run(
      `INSERT INTO journal_entries (date, mood, notes, habits, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (date) DO UPDATE SET mood = excluded.mood, notes = excluded.notes, habits = excluded.habits, updated_at = excluded.updated_at`,
      [e.date, e.mood, e.notes, JSON.stringify(e.habits), Math.floor(now / 1000)],
    );
  }

  /** All entries (for cloud sync). */
  all(): JournalEntry[] {
    return this.db
      .all<{ date: string }>('SELECT date FROM journal_entries ORDER BY date')
      .map((r) => this.get(r.date)!)
      .filter(Boolean);
  }

  /** Writes an entry keeping its own updatedAt (cloud restore / merge). */
  put(e: JournalEntry) {
    this.save(e, e.updatedAt * 1000);
  }

  datesWithEntries(from: LocalDate, to: LocalDate): LocalDate[] {
    return this.db
      .all<{ date: string }>(
        "SELECT date FROM journal_entries WHERE date >= ? AND date <= ? AND (mood IS NOT NULL OR notes <> '' OR habits <> '[]')",
        [from, to],
      )
      .map((r) => r.date);
  }
}
