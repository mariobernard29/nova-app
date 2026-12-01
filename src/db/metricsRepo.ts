/** daily_metrics: one row of scores and nightly inputs per local date. */
import type { LocalDate } from '@/lib/dates';

import { first, type SqlDb, type SqlValue } from './sql';

export interface DailyMetricsRow {
  date: LocalDate;
  device_id: string | null;
  status: 'ok' | 'calibrating' | 'no_data';
  readiness: number | null;
  readiness_label: 'optimal' | 'good' | 'fair' | 'attention' | null;
  recovery: number | null;
  recovery_zone: 'high' | 'medium' | 'low' | null;
  sleep_score: number | null;
  sleep_min: number | null;
  in_bed_min: number | null;
  efficiency: number | null;
  latency_min: number | null;
  consistency: number | null;
  sleep_need_min: number | null;
  deep_min: number | null;
  rem_min: number | null;
  strain: number | null;
  strain_level: 'light' | 'moderate' | 'high' | 'all_out' | null;
  trimp: number | null;
  training_load: number | null;
  rhr: number | null;
  hrv: number | null;
  temp: number | null;
  temp_dev: number | null;
  spo2: number | null;
  steps: number | null;
  kcal: number | null;
  algo_version: number;
  computed_at: number;
}

const COLS: (keyof DailyMetricsRow)[] = [
  'date',
  'device_id',
  'status',
  'readiness',
  'readiness_label',
  'recovery',
  'recovery_zone',
  'sleep_score',
  'sleep_min',
  'in_bed_min',
  'efficiency',
  'latency_min',
  'consistency',
  'sleep_need_min',
  'deep_min',
  'rem_min',
  'strain',
  'strain_level',
  'trimp',
  'training_load',
  'rhr',
  'hrv',
  'temp',
  'temp_dev',
  'spo2',
  'steps',
  'kcal',
  'algo_version',
  'computed_at',
];

export class MetricsRepo {
  constructor(readonly db: SqlDb) {}

  upsert(row: DailyMetricsRow) {
    const set = COLS.filter((c) => c !== 'date')
      .map((c) => `${c} = excluded.${c}`)
      .join(', ');
    this.db.run(
      `INSERT INTO daily_metrics (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})
       ON CONFLICT (date) DO UPDATE SET ${set}`,
      COLS.map((c) => row[c] as SqlValue),
    );
  }

  get(date: LocalDate): DailyMetricsRow | null {
    return first<DailyMetricsRow>(this.db, 'SELECT * FROM daily_metrics WHERE date = ?', [date]);
  }

  /** Rows strictly before `date`, most recent first. */
  before(date: LocalDate, limit: number): DailyMetricsRow[] {
    return this.db.all<DailyMetricsRow>('SELECT * FROM daily_metrics WHERE date < ? ORDER BY date DESC LIMIT ?', [date, limit]);
  }

  /** Inclusive range, oldest first. */
  range(from: LocalDate, to: LocalDate): DailyMetricsRow[] {
    return this.db.all<DailyMetricsRow>('SELECT * FROM daily_metrics WHERE date >= ? AND date <= ? ORDER BY date', [from, to]);
  }

  count(): number {
    return first<{ n: number }>(this.db, 'SELECT COUNT(*) AS n FROM daily_metrics')!.n;
  }
}
