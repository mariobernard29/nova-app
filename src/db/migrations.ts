/**
 * Schema migrations, applied in order and tracked with PRAGMA user_version.
 * Timestamps are UTC seconds; `date`/`night_of` are local calendar dates ('YYYY-MM-DD').
 */
import type { SqlDb } from './sql';

export const MIGRATIONS: string[] = [
  // 1 — raw device data + sync bookkeeping (docs/PLAN.md §3.4)
  `
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    model TEXT NOT NULL,
    firmware TEXT,
    hardware TEXT,
    capabilities TEXT,
    last_seen_at INTEGER,
    last_battery INTEGER
  );
  CREATE TABLE hr_samples (
    device_id TEXT NOT NULL,
    ts INTEGER NOT NULL,
    bpm INTEGER NOT NULL,
    source TEXT NOT NULL,
    PRIMARY KEY (device_id, ts, source)
  ) WITHOUT ROWID;
  CREATE INDEX hr_samples_ts ON hr_samples (ts);
  CREATE TABLE activity_hourly (
    device_id TEXT NOT NULL,
    ts INTEGER NOT NULL,
    steps INTEGER NOT NULL,
    kcal REAL NOT NULL,
    distance_m INTEGER NOT NULL,
    PRIMARY KEY (device_id, ts)
  ) WITHOUT ROWID;
  CREATE TABLE hrv_samples (device_id TEXT NOT NULL, ts INTEGER NOT NULL, value INTEGER NOT NULL, PRIMARY KEY (device_id, ts)) WITHOUT ROWID;
  CREATE TABLE stress_samples (device_id TEXT NOT NULL, ts INTEGER NOT NULL, value INTEGER NOT NULL, PRIMARY KEY (device_id, ts)) WITHOUT ROWID;
  CREATE TABLE temp_samples (device_id TEXT NOT NULL, ts INTEGER NOT NULL, value REAL NOT NULL, PRIMARY KEY (device_id, ts)) WITHOUT ROWID;
  CREATE TABLE spo2_hourly (
    device_id TEXT NOT NULL,
    ts INTEGER NOT NULL,
    min INTEGER NOT NULL,
    max INTEGER NOT NULL,
    PRIMARY KEY (device_id, ts)
  ) WITHOUT ROWID;
  CREATE TABLE sleep_sessions (
    device_id TEXT NOT NULL,
    night_of TEXT NOT NULL,
    start_ts INTEGER NOT NULL,
    end_ts INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'device',
    PRIMARY KEY (device_id, night_of)
  ) WITHOUT ROWID;
  CREATE TABLE sleep_segments (
    device_id TEXT NOT NULL,
    night_of TEXT NOT NULL,
    start_ts INTEGER NOT NULL,
    minutes INTEGER NOT NULL,
    stage TEXT NOT NULL,
    PRIMARY KEY (device_id, night_of, start_ts)
  ) WITHOUT ROWID;
  CREATE TABLE sync_cursor (
    device_id TEXT NOT NULL,
    data_type TEXT NOT NULL,
    last_complete_day TEXT,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (device_id, data_type)
  ) WITHOUT ROWID;
  CREATE TABLE sync_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT NOT NULL,
    trigger TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    status TEXT NOT NULL,
    items INTEGER NOT NULL DEFAULT 0,
    detail TEXT,
    error TEXT
  );
  `,
  // 2 — daily scores (docs/PLAN.md §5); one row per local date, recomputed after each sync
  `
  CREATE TABLE daily_metrics (
    date TEXT PRIMARY KEY,
    device_id TEXT,
    status TEXT NOT NULL,
    readiness INTEGER,
    readiness_label TEXT,
    recovery INTEGER,
    recovery_zone TEXT,
    sleep_score INTEGER,
    sleep_min INTEGER,
    in_bed_min INTEGER,
    efficiency REAL,
    latency_min INTEGER,
    consistency REAL,
    sleep_need_min INTEGER,
    deep_min INTEGER,
    rem_min INTEGER,
    strain REAL,
    strain_level TEXT,
    trimp INTEGER,
    training_load INTEGER,
    rhr REAL,
    hrv REAL,
    temp REAL,
    temp_dev REAL,
    spo2 REAL,
    steps INTEGER,
    kcal REAL,
    algo_version INTEGER NOT NULL,
    computed_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  `,
  // 3 — journal (docs/PLAN.md §3.4): mood 1-4, notes, habits JSON; per-field updated_at for cloud LWW later
  `
  CREATE TABLE journal_entries (
    date TEXT PRIMARY KEY,
    mood INTEGER,
    notes TEXT,
    habits TEXT,
    updated_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  `,
  // 4 — nutrition: food catalog cache (Open Food Facts / generic / custom) and the food log.
  // Entries copy the nutrients so editing a food never rewrites history; deletes are soft (cloud sync).
  `
  CREATE TABLE foods (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    barcode TEXT,
    name TEXT NOT NULL,
    brand TEXT,
    kcal_100g REAL NOT NULL,
    protein_100g REAL NOT NULL,
    carbs_100g REAL NOT NULL,
    fat_100g REAL NOT NULL,
    fiber_100g REAL,
    serving_g REAL,
    serving_label TEXT,
    updated_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE INDEX foods_barcode ON foods (barcode);
  CREATE TABLE food_entries (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    meal TEXT NOT NULL,
    food_id TEXT,
    name TEXT NOT NULL,
    grams REAL NOT NULL,
    kcal REAL NOT NULL,
    protein REAL NOT NULL,
    carbs REAL NOT NULL,
    fat REAL NOT NULL,
    logged_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID;
  CREATE INDEX food_entries_date ON food_entries (date);
  `,
];

export function migrate(db: SqlDb): number {
  const current = db.all<{ user_version: number }>('PRAGMA user_version')[0]?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.tx(() => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
  return MIGRATIONS.length;
}
