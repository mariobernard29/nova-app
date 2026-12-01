/**
 * Reads/writes of device health data. Every write is idempotent: re-syncing the same data
 * changes nothing (upserts only touch rows whose values differ), so `changes` = new or corrected rows.
 */
import type { LocalDate } from '@/lib/dates';

import { first, type SqlDb, type SqlValue } from './sql';

export type SeriesTable = 'hrv_samples' | 'stress_samples' | 'temp_samples';
export type HrSource = 'history' | 'spot' | 'live';
export type SleepStageName = 'light' | 'deep' | 'rem' | 'awake' | 'unknown';

export interface DeviceRow {
  id: string;
  name: string;
  model: string;
  firmware: string | null;
  hardware: string | null;
  capabilities: string | null;
}

export interface SyncLogRow {
  id: number;
  device_id: string;
  trigger: string;
  started_at: number;
  finished_at: number | null;
  status: 'running' | 'ok' | 'partial' | 'error';
  items: number;
  detail: string | null;
  error: string | null;
}

export interface SleepNight {
  nightOf: LocalDate;
  startTs: number;
  endTs: number;
  segments: { startTs: number; minutes: number; stage: SleepStageName }[];
}

const CHUNK = 200;

export class HealthRepo {
  constructor(readonly db: SqlDb) {}

  /** Batched multi-row upsert; returns rows inserted or changed. */
  private upsert(table: string, cols: string[], key: string[], rows: SqlValue[][]): number {
    if (rows.length === 0) return 0;
    const vals = cols.filter((c) => !key.includes(c));
    const set = vals.map((c) => `${c} = excluded.${c}`).join(', ');
    const differs = vals.map((c) => `${table}.${c} IS NOT excluded.${c}`).join(' OR ');
    let changes = 0;
    this.db.tx(() => {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const part = rows.slice(i, i + CHUNK);
        const ph = part.map(() => `(${cols.map(() => '?').join(', ')})`).join(', ');
        const sql =
          `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${ph} ` +
          (vals.length ? `ON CONFLICT (${key.join(', ')}) DO UPDATE SET ${set} WHERE ${differs}` : 'ON CONFLICT DO NOTHING');
        changes += this.db.run(sql, part.flat()).changes;
      }
    });
    return changes;
  }

  upsertDevice(d: DeviceRow & { lastSeenAt?: number; lastBattery?: number | null }) {
    this.db.run(
      `INSERT INTO devices (id, name, model, firmware, hardware, capabilities, last_seen_at, last_battery)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, model = excluded.model,
         firmware = COALESCE(excluded.firmware, devices.firmware), hardware = COALESCE(excluded.hardware, devices.hardware),
         capabilities = COALESCE(excluded.capabilities, devices.capabilities),
         last_seen_at = COALESCE(excluded.last_seen_at, devices.last_seen_at),
         last_battery = COALESCE(excluded.last_battery, devices.last_battery)`,
      [d.id, d.name, d.model, d.firmware, d.hardware, d.capabilities, d.lastSeenAt ?? null, d.lastBattery ?? null],
    );
  }

  upsertHr(deviceId: string, rows: { ts: number; bpm: number }[], source: HrSource = 'history') {
    return this.upsert(
      'hr_samples',
      ['device_id', 'ts', 'source', 'bpm'],
      ['device_id', 'ts', 'source'],
      rows.map((r) => [deviceId, r.ts, source, r.bpm]),
    );
  }

  upsertActivity(deviceId: string, rows: { ts: number; steps: number; kcal: number; distanceM: number }[]) {
    return this.upsert(
      'activity_hourly',
      ['device_id', 'ts', 'steps', 'kcal', 'distance_m'],
      ['device_id', 'ts'],
      rows.map((r) => [deviceId, r.ts, r.steps, r.kcal, r.distanceM]),
    );
  }

  upsertSeries(table: SeriesTable, deviceId: string, rows: { ts: number; value: number }[]) {
    return this.upsert(
      table,
      ['device_id', 'ts', 'value'],
      ['device_id', 'ts'],
      rows.map((r) => [deviceId, r.ts, r.value]),
    );
  }

  upsertSpo2(deviceId: string, rows: { ts: number; min: number; max: number }[]) {
    return this.upsert(
      'spo2_hourly',
      ['device_id', 'ts', 'min', 'max'],
      ['device_id', 'ts'],
      rows.map((r) => [deviceId, r.ts, r.min, r.max]),
    );
  }

  /** Replaces one night (session + segments) atomically; returns 0 when nothing changed. */
  replaceSleep(deviceId: string, night: SleepNight): number {
    const existing = this.sleepNight(deviceId, night.nightOf);
    if (existing && JSON.stringify(existing) === JSON.stringify(night)) return 0;
    this.db.tx(() => {
      this.db.run('DELETE FROM sleep_segments WHERE device_id = ? AND night_of = ?', [deviceId, night.nightOf]);
      this.db.run(
        `INSERT INTO sleep_sessions (device_id, night_of, start_ts, end_ts) VALUES (?, ?, ?, ?)
         ON CONFLICT (device_id, night_of) DO UPDATE SET start_ts = excluded.start_ts, end_ts = excluded.end_ts`,
        [deviceId, night.nightOf, night.startTs, night.endTs],
      );
      for (const s of night.segments)
        this.db.run(
          'INSERT OR REPLACE INTO sleep_segments (device_id, night_of, start_ts, minutes, stage) VALUES (?, ?, ?, ?, ?)',
          [deviceId, night.nightOf, s.startTs, s.minutes, s.stage],
        );
    });
    return 1 + night.segments.length;
  }

  // ---------------------------------------------------------------- sync bookkeeping

  getCursor(deviceId: string, dataType: string): LocalDate | null {
    return (
      first<{ last_complete_day: string | null }>(
        this.db,
        'SELECT last_complete_day FROM sync_cursor WHERE device_id = ? AND data_type = ?',
        [deviceId, dataType],
      )?.last_complete_day ?? null
    );
  }

  setCursor(deviceId: string, dataType: string, day: LocalDate, now = Date.now()) {
    this.db.run(
      `INSERT INTO sync_cursor (device_id, data_type, last_complete_day, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (device_id, data_type) DO UPDATE SET last_complete_day = excluded.last_complete_day, updated_at = excluded.updated_at`,
      [deviceId, dataType, day, Math.floor(now / 1000)],
    );
  }

  logStart(deviceId: string, trigger: string, now = Date.now()): number {
    this.db.run("INSERT INTO sync_log (device_id, trigger, started_at, status) VALUES (?, ?, ?, 'running')", [
      deviceId,
      trigger,
      Math.floor(now / 1000),
    ]);
    return first<{ id: number }>(this.db, 'SELECT last_insert_rowid() AS id')!.id;
  }

  logFinish(
    id: number,
    r: { status: SyncLogRow['status']; items: number; detail?: unknown; error?: string | null },
    now = Date.now(),
  ) {
    this.db.run('UPDATE sync_log SET finished_at = ?, status = ?, items = ?, detail = ?, error = ? WHERE id = ?', [
      Math.floor(now / 1000),
      r.status,
      r.items,
      r.detail === undefined ? null : JSON.stringify(r.detail),
      r.error ?? null,
      id,
    ]);
  }

  recentLogs(limit = 20): SyncLogRow[] {
    return this.db.all<SyncLogRow>('SELECT * FROM sync_log ORDER BY id DESC LIMIT ?', [limit]);
  }

  lastSuccessfulSync(deviceId?: string): SyncLogRow | null {
    return deviceId
      ? first<SyncLogRow>(
          this.db,
          "SELECT * FROM sync_log WHERE device_id = ? AND status IN ('ok','partial') ORDER BY id DESC LIMIT 1",
          [deviceId],
        )
      : first<SyncLogRow>(this.db, "SELECT * FROM sync_log WHERE status IN ('ok','partial') ORDER BY id DESC LIMIT 1");
  }

  // ---------------------------------------------------------------- reads for the UI

  hrBetween(fromTs: number, toTs: number, source: HrSource = 'history') {
    return this.db.all<{ ts: number; bpm: number }>(
      'SELECT ts, bpm FROM hr_samples WHERE source = ? AND ts >= ? AND ts < ? ORDER BY ts',
      [source, fromTs, toTs],
    );
  }

  activityTotals(fromTs: number, toTs: number) {
    return (
      first<{ steps: number | null; kcal: number | null; distance_m: number | null }>(
        this.db,
        'SELECT SUM(steps) AS steps, SUM(kcal) AS kcal, SUM(distance_m) AS distance_m FROM activity_hourly WHERE ts >= ? AND ts < ?',
        [fromTs, toTs],
      ) ?? { steps: null, kcal: null, distance_m: null }
    );
  }

  activityBetween(fromTs: number, toTs: number) {
    return this.db.all<{ ts: number; steps: number; kcal: number }>(
      'SELECT ts, steps, kcal FROM activity_hourly WHERE ts >= ? AND ts < ? ORDER BY ts',
      [fromTs, toTs],
    );
  }

  /** Oldest HR sample instant and oldest night (by its wake-up date), to know how far back scores can go. */
  earliestData(): { hrTs: number | null; nightOf: string | null } {
    const hr = first<{ t: number | null }>(this.db, 'SELECT MIN(ts) AS t FROM hr_samples')?.t ?? null;
    const night = first<{ d: string | null }>(this.db, 'SELECT MIN(night_of) AS d FROM sleep_sessions')?.d ?? null;
    return { hrTs: hr, nightOf: night };
  }

  seriesBetween(table: SeriesTable, fromTs: number, toTs: number) {
    return this.db.all<{ ts: number; value: number }>(`SELECT ts, value FROM ${table} WHERE ts >= ? AND ts < ? ORDER BY ts`, [
      fromTs,
      toTs,
    ]);
  }

  spo2Between(fromTs: number, toTs: number) {
    return this.db.all<{ ts: number; min: number; max: number }>(
      'SELECT ts, min, max FROM spo2_hourly WHERE ts >= ? AND ts < ? ORDER BY ts',
      [fromTs, toTs],
    );
  }

  sleepNight(deviceId: string, nightOf: LocalDate): SleepNight | null {
    const s = first<{ start_ts: number; end_ts: number }>(
      this.db,
      'SELECT start_ts, end_ts FROM sleep_sessions WHERE device_id = ? AND night_of = ?',
      [deviceId, nightOf],
    );
    if (!s) return null;
    const segments = this.db
      .all<{ start_ts: number; minutes: number; stage: SleepStageName }>(
        'SELECT start_ts, minutes, stage FROM sleep_segments WHERE device_id = ? AND night_of = ? ORDER BY start_ts',
        [deviceId, nightOf],
      )
      .map((r) => ({ startTs: r.start_ts, minutes: r.minutes, stage: r.stage }));
    return { nightOf, startTs: s.start_ts, endTs: s.end_ts, segments };
  }

  latestNight(): (SleepNight & { deviceId: string }) | null {
    const r = first<{ device_id: string; night_of: string }>(
      this.db,
      'SELECT device_id, night_of FROM sleep_sessions ORDER BY night_of DESC LIMIT 1',
    );
    if (!r) return null;
    return { deviceId: r.device_id, ...this.sleepNight(r.device_id, r.night_of)! };
  }

  /** Row counts and covered range per table (Ajustes → Diagnóstico). */
  coverage() {
    const tables = ['hr_samples', 'activity_hourly', 'hrv_samples', 'stress_samples', 'temp_samples', 'spo2_hourly'] as const;
    const out: Record<string, { rows: number; fromTs: number | null; toTs: number | null }> = {};
    for (const t of tables) {
      const r = first<{ n: number; a: number | null; b: number | null }>(
        this.db,
        `SELECT COUNT(*) AS n, MIN(ts) AS a, MAX(ts) AS b FROM ${t}`,
      )!;
      out[t] = { rows: r.n, fromTs: r.a, toTs: r.b };
    }
    const n = first<{ n: number }>(this.db, 'SELECT COUNT(*) AS n FROM sleep_sessions')!.n;
    out.sleep_sessions = { rows: n, fromTs: null, toTs: null };
    return out;
  }
}
