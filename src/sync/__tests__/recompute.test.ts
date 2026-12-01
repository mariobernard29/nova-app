import { describe, expect, it } from 'vitest';

import { HealthRepo } from '@/db/healthRepo';
import { MetricsRepo } from '@/db/metricsRepo';
import { MockTransport } from '@/devices/mock/MockTransport';
import { createY25Adapter } from '@/devices/yawell/Y25Adapter';
import { addDays, localDateOf } from '@/lib/dates';
import { ALGO_VERSION } from '@/metrics/config';

import { migratedDb } from '../../db/__tests__/nodeSql';
import { syncHistory } from '../engine';
import { recomputeMetrics } from '../recompute';

const now = new Date(2026, 10, 27, 14, 30);
const today = localDateOf(now);

async function synced(historyDays = 7) {
  const t = new MockTransport({ latencyMs: 0, replyMs: 0, now: () => now, historyDays });
  const s = await createY25Adapter().connect(t, t.device.id, { settleMs: 0 });
  const repo = new HealthRepo(migratedDb());
  await syncHistory(s, repo, { trigger: 'test', now });
  await s.disconnect();
  return { t, repo, deviceId: s.id };
}

describe('recomputeMetrics on synced fake-band data', () => {
  it('calibrates for 4 nights, then scores every day within bounds', async () => {
    const { repo, deviceId } = await synced(7);
    const rows = recomputeMetrics(repo, deviceId, { now });
    expect(rows.map((r) => r.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)));

    // The first 4 nights have no baseline yet → calibrating (sleep + strain still computed).
    expect(rows.slice(0, 4).every((r) => r.status === 'calibrating' && r.recovery === null && r.sleep_score !== null)).toBe(true);
    const scored = rows.slice(4);
    expect(scored.every((r) => r.status === 'ok')).toBe(true);
    for (const r of scored) {
      expect(r.readiness).toBeGreaterThanOrEqual(0);
      expect(r.readiness).toBeLessThanOrEqual(100);
      expect(r.recovery).toBeGreaterThanOrEqual(0);
      expect(r.recovery).toBeLessThanOrEqual(100);
      expect(r.sleep_score).toBeGreaterThan(40);
      expect(r.algo_version).toBe(ALGO_VERSION);
    }
    for (const r of rows) {
      expect(r.strain).toBeGreaterThanOrEqual(0);
      expect(r.strain).toBeLessThanOrEqual(21);
      expect(r.rhr).toBeGreaterThan(45);
      expect(r.rhr).toBeLessThan(65);
      expect(r.hrv).toBeGreaterThan(40);
      expect(r.spo2).toBeGreaterThanOrEqual(94);
    }
  }, 20000);

  it('is deterministic and only touches recent days once history exists', async () => {
    const { repo, deviceId } = await synced(7);
    const first = recomputeMetrics(repo, deviceId, { now });
    const second = recomputeMetrics(repo, deviceId, { now, days: 3 });
    expect(second.map((r) => r.date)).toEqual([addDays(today, -2), addDays(today, -1), today]);
    const strip = (r: { computed_at: number }) => ({ ...r, computed_at: 0 });
    expect(second.map(strip)).toEqual(first.slice(-3).map(strip));
    expect(new MetricsRepo(repo.db).count()).toBe(7);
  }, 20000);

  it('stays in calibration with only 2 nights of history (like the real Y25 in M0)', async () => {
    const { repo, deviceId } = await synced(2);
    const rows = recomputeMetrics(repo, deviceId, { now });
    expect(rows.every((r) => r.status !== 'ok')).toBe(true);
    expect(rows.at(-1)!.sleep_score).not.toBeNull();
  }, 20000);

  it('returns nothing without data', () => {
    expect(recomputeMetrics(new HealthRepo(migratedDb()), 'x', { now })).toEqual([]);
  });
});
