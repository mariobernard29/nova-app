import { describe, expect, it } from 'vitest';

import { HealthRepo } from '@/db/healthRepo';
import { MockTransport } from '@/devices/mock/MockTransport';
import { createY25Adapter } from '@/devices/yawell/Y25Adapter';
import { addDays, localDateOf, localTimeMs, toSec } from '@/lib/dates';

import { migratedDb } from '../../db/__tests__/nodeSql';
import { daysToFetch, syncHistory } from '../engine';

const now = new Date(2026, 10, 27, 14, 30);
const today = localDateOf(now);

async function setup(opts: { historyDays?: number } = {}) {
  const t = new MockTransport({ latencyMs: 0, replyMs: 0, now: () => now, ...opts });
  const s = await createY25Adapter().connect(t, t.device.id, { settleMs: 0 });
  return { t, s, repo: new HealthRepo(migratedDb()) };
}

describe('daysToFetch', () => {
  it('fetches the whole window on first sync, then only what is missing (always today + yesterday)', () => {
    expect(daysToFetch(null, today)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(daysToFetch(addDays(today, -1), today)).toEqual([0, 1]);
    expect(daysToFetch(today, today)).toEqual([0, 1]);
    expect(daysToFetch(addDays(today, -3), today)).toEqual([0, 1, 2, 3]);
    expect(daysToFetch(addDays(today, -30), today)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});

describe('syncHistory against the fake band', () => {
  it('imports 7 days of every data type', async () => {
    const { t, s, repo } = await setup();
    const r = await syncHistory(s, repo, { trigger: 'test', now });
    expect(r.status).toBe('ok');

    // Every non-zero HR slot of the 7 simulated days is stored once, at the right instant.
    const expectedHr = Array.from({ length: 7 }, (_, d) => t.device.day(d)!.hr.filter(Boolean).length).reduce((a, b) => a + b);
    const cov = repo.coverage();
    expect(cov.hr_samples.rows).toBe(expectedHr);
    expect(cov.activity_hourly.rows).toBe(
      Array.from({ length: 7 }, (_, d) => t.device.day(d)!.activity.length).reduce((a, b) => a + b),
    );
    expect(cov.sleep_sessions.rows).toBe(7);
    expect(cov.spo2_hourly.rows).toBeGreaterThan(100);
    expect(cov.temp_samples.rows).toBeGreaterThan(200);
    expect(cov.hrv_samples.rows).toBeGreaterThan(100);
    expect(cov.stress_samples.rows).toBeGreaterThan(5);

    const d2 = t.device.day(2)!;
    const firstSlot = d2.hr.findIndex(Boolean);
    const stored = repo.hrBetween(toSec(localTimeMs(d2.date)), toSec(localTimeMs(addDays(d2.date, 1))));
    expect(stored[0]).toEqual({ ts: toSec(localTimeMs(d2.date, firstSlot * 5)), bpm: d2.hr[firstSlot] });

    const night = repo.sleepNight(s.id, today)!;
    expect(night.endTs).toBe(toSec(localTimeMs(today, t.device.day(0)!.sleep!.endMin)));
    expect(night.segments.reduce((a, x) => a + x.minutes, 0)).toBe((night.endTs - night.startTs) / 60);

    const totals = repo.activityTotals(toSec(localTimeMs(d2.date)), toSec(localTimeMs(addDays(d2.date, 1))));
    expect(totals.steps).toBe(d2.activity.reduce((a, x) => a + x.steps, 0));
    await s.disconnect();
  }, 20000);

  it('is idempotent and incremental on re-sync', async () => {
    const { t, s, repo } = await setup();
    await syncHistory(s, repo, { trigger: 'first', now });
    const before = repo.coverage();
    t.device.historyRequests.length = 0;

    const again = await syncHistory(s, repo, { trigger: 'second', now });
    expect(again.status).toBe('ok');
    expect(again.items).toBe(0); // nothing new, nothing duplicated
    expect(repo.coverage()).toEqual(before);
    // Only today and yesterday are re-read for day-based types.
    expect(t.device.historyRequests.filter((x) => x.startsWith('hr:'))).toEqual(['hr:0', 'hr:1']);
    expect(t.device.historyRequests.filter((x) => x.startsWith('activity:'))).toEqual(['activity:0', 'activity:1']);

    const logs = repo.recentLogs();
    expect(logs.map((l) => [l.trigger, l.status])).toEqual([
      ['second', 'ok'],
      ['first', 'ok'],
    ]);
    await s.disconnect();
  }, 20000);

  it('keeps going when one data type fails and reports partial', async () => {
    const { s, repo } = await setup();
    s.hrvDay = () => Promise.reject(new Error('boom'));
    const r = await syncHistory(s, repo, { trigger: 'test', now, retries: 0 });
    expect(r.status).toBe('partial');
    expect(r.perType.hrv?.error).toBe('boom');
    expect(r.perType.heart_rate?.items).toBeGreaterThan(0);
    expect(repo.getCursor(s.id, 'hrv')).toBeNull();
    expect(repo.getCursor(s.id, 'heart_rate')).toBe(addDays(today, -1));
    expect(repo.recentLogs()[0].error).toContain('hrv: boom');
    await s.disconnect();
  }, 20000);

  it('handles a band with less history (empty days)', async () => {
    const { s, repo } = await setup({ historyDays: 2 });
    const r = await syncHistory(s, repo, { trigger: 'test', now });
    expect(r.status).toBe('ok');
    expect(repo.coverage().sleep_sessions.rows).toBe(2);
    await s.disconnect();
  }, 20000);
});

describe('data screen summary', () => {
  it('summarises today, last night and the week from synced data', async () => {
    const { buildSummary } = await import('@/features/data/summary');
    const { t, s, repo } = await setup();
    await syncHistory(s, repo, { trigger: 'test', now });
    const sum = buildSummary(repo, now);
    const d0 = t.device.day(0)!;
    expect(sum.today.steps).toBe(d0.activity.reduce((a, x) => a + x.steps, 0));
    expect(sum.hrToday.length).toBe(d0.hr.filter(Boolean).length);
    expect(sum.lastNight?.nightOf).toBe(today);
    const sleptMin = d0.sleep!.stages.filter((x) => x.stage !== 'awake').reduce((a, x) => a + x.minutes, 0);
    expect(sum.lastNight?.asleepMin).toBe(sleptMin);
    expect(sum.vitals.spo2).toBeGreaterThanOrEqual(94);
    expect(sum.vitals.hrv).toBeGreaterThan(40);
    expect(sum.week).toHaveLength(7);
    expect(sum.week.every((d) => d.sleepMin !== null && d.steps > 0)).toBe(true);
    await s.disconnect();
  }, 20000);
});
