import { describe, expect, it } from 'vitest';

import { migratedDb } from '@/db/__tests__/nodeSql';
import { HealthRepo } from '@/db/healthRepo';
import { JournalRepo } from '@/db/journalRepo';
import { MetricsRepo } from '@/db/metricsRepo';
import { MockTransport } from '@/devices/mock/MockTransport';
import { createY25Adapter } from '@/devices/yawell/Y25Adapter';
import { localDateOf } from '@/lib/dates';
import type { Profile } from '@/stores/profileStore';
import { syncHistory } from '@/sync/engine';
import { recomputeMetrics } from '@/sync/recompute';

import { dailyFromCloud, dailyToCloud, sleepToCloud } from '../mapping';
import { cloudSync, type CloudApi, type CloudTable } from '../sync';

const now = new Date(2026, 10, 27, 14, 30);
const today = localDateOf(now);
const USER = '00000000-0000-0000-0000-000000000001';

/** In-memory stand-in for the user's rows in Supabase (RLS already scopes to one user). */
class FakeCloud implements CloudApi {
  tables = new Map<CloudTable, Map<string, Record<string, unknown>>>();
  calls: { table: CloudTable; rows: number }[] = [];
  async upsert(table: CloudTable, rows: object[], onConflict: string) {
    const t = this.tables.get(table) ?? new Map();
    for (const r of rows as Record<string, unknown>[])
      t.set(
        onConflict
          .split(',')
          .map((k) => String(r[k]))
          .join('|'),
        JSON.parse(JSON.stringify(r)),
      );
    this.tables.set(table, t);
    this.calls.push({ table, rows: rows.length });
  }
  async select<T>(table: CloudTable): Promise<T[]> {
    return [...(this.tables.get(table)?.values() ?? [])] as T[];
  }
  count(table: CloudTable) {
    return this.tables.get(table)?.size ?? 0;
  }
}

function profileBox(initial: Profile | null) {
  let p = initial;
  return { get: () => p, set: async (x: Profile) => void (p = x), current: () => p };
}

async function phoneWithData() {
  const t = new MockTransport({ latencyMs: 0, replyMs: 0, now: () => now });
  const s = await createY25Adapter().connect(t, t.device.id, { settleMs: 0 });
  const repo = new HealthRepo(migratedDb());
  await syncHistory(s, repo, { trigger: 'test', now });
  recomputeMetrics(repo, s.id, { now });
  await s.disconnect();
  return repo;
}

const PROFILE: Profile = {
  birthYear: 1994,
  sex: 'male',
  heightCm: 175,
  weightKg: 72,
  sleepGoalMin: 480,
  stepsGoal: 8000,
  updatedAt: 1_000_000,
};

describe('cloud mapping', () => {
  it('round-trips daily metrics and summarizes sleep without segments', async () => {
    const repo = await phoneWithData();
    const row = new MetricsRepo(repo.db).get(today)!;
    expect(dailyFromCloud(dailyToCloud(USER, row))).toEqual({ ...row, device_id: null });
    const night = repo.latestNight()!;
    const s = sleepToCloud(USER, night);
    expect(s).not.toHaveProperty('segments');
    expect(s.asleep_min + s.awake_min).toBe(night.segments.reduce((a, x) => a + x.minutes, 0));
  }, 20000);
});

describe('cloudSync', () => {
  it('pushes aggregates, then only what changed', async () => {
    const repo = await phoneWithData();
    new JournalRepo(repo.db).save({ date: today, mood: 3, notes: 'Bien', habits: ['workout'] }, 2_000_000);
    const cloud = new FakeCloud();
    const prof = profileBox(PROFILE);

    const first = await cloudSync(cloud, repo, USER, { pushedAt: 0 }, prof, now);
    expect(first.pushed.metrics).toBe(7);
    expect(first.pushed.sleep).toBe(7);
    expect(first.pushed.journal).toBe(1);
    expect(first.pushed.profile).toBe(true);
    expect(cloud.count('daily_metrics')).toBe(7);
    expect([...cloud.tables.get('daily_metrics')!.values()].every((r) => r.user_id === USER)).toBe(true);

    const second = await cloudSync(cloud, repo, USER, first.state, prof, now);
    expect(second.pushed.metrics).toBe(0);
    expect(second.pushed.journal).toBe(0);
    expect(second.pushed.profile).toBe(false);
  }, 20000);

  it('restores scores, journal and profile on a new phone', async () => {
    const phoneA = await phoneWithData();
    new JournalRepo(phoneA.db).save({ date: today, mood: 4, notes: 'Genial', habits: [] }, 2_000_000);
    const cloud = new FakeCloud();
    await cloudSync(cloud, phoneA, USER, { pushedAt: 0 }, profileBox(PROFILE), now);

    const phoneB = new HealthRepo(migratedDb());
    const profB = profileBox(null);
    const r = await cloudSync(cloud, phoneB, USER, { pushedAt: 0 }, profB, now);
    expect(r.pulled.metrics).toBe(7);
    expect(new MetricsRepo(phoneB.db).get(today)?.sleep_score).toBe(new MetricsRepo(phoneA.db).get(today)?.sleep_score);
    expect(new JournalRepo(phoneB.db).get(today)).toMatchObject({ mood: 4, notes: 'Genial' });
    expect(profB.current()).toMatchObject({ birthYear: 1994, heightCm: 175 });
  }, 20000);

  it('journal: the newest edit wins in both directions', async () => {
    const cloud = new FakeCloud();
    const a = new HealthRepo(migratedDb());
    const b = new HealthRepo(migratedDb());
    new JournalRepo(a.db).save({ date: today, mood: 2, notes: 'A viejo', habits: [] }, 1_000_000);
    await cloudSync(cloud, a, USER, { pushedAt: 0 }, profileBox(null), now);
    await cloudSync(cloud, b, USER, { pushedAt: 0 }, profileBox(null), now); // b pulls A's entry
    new JournalRepo(b.db).save({ date: today, mood: 4, notes: 'B nuevo', habits: [] }, 5_000_000);
    await cloudSync(cloud, b, USER, { pushedAt: 0 }, profileBox(null), now); // b pushes newer
    const r = await cloudSync(cloud, a, USER, { pushedAt: 0 }, profileBox(null), now); // a pulls it
    expect(r.pulled.journal).toBe(1);
    expect(new JournalRepo(a.db).get(today)).toMatchObject({ mood: 4, notes: 'B nuevo' });
  });
});

describe('nutrition cloud sync', () => {
  it('merges the food log both ways by updated_at, including deletes and custom foods', async () => {
    const { NutritionRepo } = await import('@/db/nutritionRepo');
    const { syncNutrition } = await import('../sync');
    const cloud = new FakeCloud();
    const phoneA = new NutritionRepo(migratedDb());
    const phoneB = new NutritionRepo(migratedDb());
    const base = { date: today, meal: 'lunch' as const, foodId: null, grams: 100, protein: 1, carbs: 2, fat: 3 };
    phoneA.addEntry({ ...base, id: 'e1', name: 'Tacos', kcal: 400 }, 100);
    phoneA.upsertFood({
      id: 'custom:1',
      source: 'custom',
      barcode: '750',
      name: 'Barra',
      brand: null,
      per100: { kcal: 380, protein: 10, carbs: 60, fat: 10, fiber: null },
      serving: { grams: 40, label: '1 barra' },
      updatedAt: 100,
    });
    expect(await syncNutrition(cloud, phoneA, USER)).toEqual({ pushed: 2, pulled: 0 });

    // New phone restores, then deletes the entry; the delete reaches phone A.
    expect((await syncNutrition(cloud, phoneB, USER)).pulled).toBe(2);
    expect(phoneB.entriesOn(today).map((e) => e.name)).toEqual(['Tacos']);
    expect(phoneB.foodByBarcode('750')?.per100.kcal).toBe(380);
    phoneB.softDelete('e1', 200);
    await syncNutrition(cloud, phoneB, USER);
    await syncNutrition(cloud, phoneA, USER);
    expect(phoneA.entriesOn(today)).toEqual([]);
    expect(phoneA.entry('e1')?.deleted).toBe(true);
  });
});
