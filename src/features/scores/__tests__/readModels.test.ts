import { describe, expect, it } from 'vitest';

import { migratedDb } from '@/db/__tests__/nodeSql';
import { HealthRepo } from '@/db/healthRepo';
import { JournalRepo } from '@/db/journalRepo';
import { MockTransport } from '@/devices/mock/MockTransport';
import { createY25Adapter } from '@/devices/yawell/Y25Adapter';
import { addDays, localDateOf } from '@/lib/dates';
import { syncHistory } from '@/sync/engine';
import { recomputeMetrics } from '@/sync/recompute';

import { trendFor, vitalsFor } from '../health';
import { weekOf } from '../week';

const now = new Date(2026, 10, 27, 14, 30);
const today = localDateOf(now);

async function scoredDb() {
  const t = new MockTransport({ latencyMs: 0, replyMs: 0, now: () => now });
  const s = await createY25Adapter().connect(t, t.device.id, { settleMs: 0 });
  const repo = new HealthRepo(migratedDb());
  await syncHistory(s, repo, { trigger: 'test', now });
  recomputeMetrics(repo, s.id, { now });
  await s.disconnect();
  return repo.db;
}

describe('screen read-models', () => {
  it('health monitor: personal ranges once calibrated', async () => {
    const db = await scoredDb();
    const { vitals } = vitalsFor(db, today);
    expect(vitals.map((v) => v.key)).toEqual(['rhr', 'hrv', 'spo2', 'temp']);
    for (const v of vitals) {
      expect(v.baseline).not.toBeNull();
      expect(v.range![0]).toBeLessThan(v.range![1]);
      expect(['within', 'elevated', 'low']).toContain(v.status);
    }
    expect(vitalsFor(db, addDays(today, -5)).vitals.every((v) => v.status === 'calibrating')).toBe(true);
  }, 20000);

  it('trends: one point per day with gaps, average and delta', async () => {
    const db = await scoredDb();
    const t7 = trendFor(db, 'sleep_min', 7, today);
    expect(t7.points).toHaveLength(7);
    expect(t7.points.at(-1)!.date).toBe(today);
    expect(t7.points.every((p) => p.value !== null && p.value > 300)).toBe(true);
    expect(t7.avg).toBeGreaterThan(300);
    expect(t7.delta).toBeNull(); // no previous 7 days on the band

    const r30 = trendFor(db, 'readiness', 30, today);
    expect(r30.points).toHaveLength(30);
    expect(r30.points.filter((p) => p.value !== null).length).toBe(3); // scored only after 4 calibration nights
  }, 20000);

  it('week view labels the last 7 days', async () => {
    const db = await scoredDb();
    const w = weekOf(db, today);
    expect(w.map((d) => d.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)));
    expect(w.every((d) => d.label.length === 1 && d.row !== null)).toBe(true);
  }, 20000);
});

describe('journal', () => {
  it('saves, overwrites and lists days with entries', () => {
    const j = new JournalRepo(migratedDb());
    expect(j.get(today)).toBeNull();
    j.save({ date: today, mood: 3, notes: 'Buen día', habits: ['workout'] }, 1_000_000);
    j.save({ date: today, mood: 4, notes: 'Genial', habits: ['workout', 'meditation'] }, 2_000_000);
    j.save({ date: addDays(today, -1), mood: null, notes: '', habits: [] });
    expect(j.get(today)).toEqual({ date: today, mood: 4, notes: 'Genial', habits: ['workout', 'meditation'], updatedAt: 2000 });
    expect(j.datesWithEntries(addDays(today, -6), today)).toEqual([today]);
  });
});
