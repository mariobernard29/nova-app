/**
 * Phone ⇄ Supabase sync (docs/PLAN.md §3.6). The phone is the source of truth for scores; the cloud
 * keeps aggregates so a new phone can restore history and the journal.
 * - Push: daily_metrics computed since the last push (all on the first run), sleep summaries of the
 *   recent nights, journal entries, profile.
 * - Pull: journal (last-writer-wins by updated_at), profile when there is none locally, and the whole
 *   score history when the local DB is empty (reinstall / new phone).
 * Pure TS over a tiny CloudApi so it runs in tests against an in-memory fake.
 */
import type { HealthRepo } from '@/db/healthRepo';
import { JournalRepo } from '@/db/journalRepo';
import { MetricsRepo } from '@/db/metricsRepo';
import { NutritionRepo } from '@/db/nutritionRepo';
import { addDays, localDateOf } from '@/lib/dates';
import type { Profile } from '@/stores/profileStore';

import {
  cloudWins,
  customFoodFromCloud,
  customFoodToCloud,
  dailyFromCloud,
  dailyToCloud,
  foodEntryFromCloud,
  foodEntryToCloud,
  journalFromCloud,
  journalToCloud,
  profileFromCloud,
  profileToCloud,
  sleepToCloud,
  type CloudCustomFood,
  type CloudDailyMetrics,
  type CloudFoodEntry,
  type CloudJournal,
  type CloudProfile,
} from './mapping';

export type CloudTable =
  'daily_metrics' | 'sleep_summaries' | 'journal_entries' | 'profiles' | 'devices' | 'food_entries' | 'custom_foods';

export interface CloudApi {
  upsert(table: CloudTable, rows: object[], onConflict: string): Promise<void>;
  /** Rows of the signed-in user (RLS scopes them), optionally only where `column >= value`. */
  select<T>(table: CloudTable, since?: { column: string; value: string }): Promise<T[]>;
}

export interface CloudSyncState {
  /** Unix seconds of the last successful push of daily_metrics. */
  pushedAt: number;
}

export interface CloudSyncResult {
  pushed: { metrics: number; sleep: number; journal: number; profile: boolean; food: number };
  pulled: { metrics: number; journal: number; profile: boolean; food: number };
  /** Nutrition sync failed (e.g. the cloud schema is older); the rest still synced. */
  foodError?: string;
  state: CloudSyncState;
}

const CHUNK = 200;

async function upsertChunked(api: CloudApi, table: CloudTable, rows: object[], onConflict: string) {
  for (let i = 0; i < rows.length; i += CHUNK) await api.upsert(table, rows.slice(i, i + CHUNK), onConflict);
}

export async function cloudSync(
  api: CloudApi,
  repo: HealthRepo,
  userId: string,
  state: CloudSyncState,
  profile: { get(): Profile | null; set(p: Profile): Promise<void> },
  now = new Date(),
): Promise<CloudSyncResult> {
  const metrics = new MetricsRepo(repo.db);
  const journal = new JournalRepo(repo.db);
  const result: CloudSyncResult = {
    pushed: { metrics: 0, sleep: 0, journal: 0, profile: false, food: 0 },
    pulled: { metrics: 0, journal: 0, profile: false, food: 0 },
    state: { ...state },
  };

  // 1. Restore scores on an empty phone.
  if (metrics.count() === 0) {
    const rows = await api.select<CloudDailyMetrics>('daily_metrics');
    repo.db.tx(() => rows.forEach((r) => metrics.upsert(dailyFromCloud(r))));
    result.pulled.metrics = rows.length;
  }

  // 2. Push scores computed since the last push.
  const fresh = repo.db.all<{ date: string }>('SELECT date FROM daily_metrics WHERE computed_at > ? ORDER BY date', [
    state.pushedAt,
  ]);
  const toPush = fresh.map((r) => dailyToCloud(userId, metrics.get(r.date)!));
  await upsertChunked(api, 'daily_metrics', toPush, 'user_id,date');
  result.pushed.metrics = toPush.length;

  // 3. Sleep summaries: all nights the first time, then the last 8 nights (sleep can be re-synced).
  const today = localDateOf(now);
  const nights = repo.db
    .all<{ device_id: string; night_of: string }>(
      state.pushedAt === 0
        ? 'SELECT device_id, night_of FROM sleep_sessions'
        : 'SELECT device_id, night_of FROM sleep_sessions WHERE night_of >= ?',
      state.pushedAt === 0 ? [] : [addDays(today, -7)],
    )
    .map((r) => repo.sleepNight(r.device_id, r.night_of))
    .filter((n): n is NonNullable<typeof n> => n !== null)
    .map((n) => sleepToCloud(userId, n));
  await upsertChunked(api, 'sleep_summaries', nights, 'user_id,night_of');
  result.pushed.sleep = nights.length;

  // 4. Journal: merge both ways, newest updated_at wins.
  const remote = (await api.select<CloudJournal>('journal_entries')).map(journalFromCloud);
  const remoteByDate = new Map(remote.map((e) => [e.date, e]));
  for (const r of remote) {
    if (cloudWins(journal.get(r.date), r)) {
      journal.put(r);
      result.pulled.journal++;
    }
  }
  const localNewer = journal.all().filter((l) => {
    const r = remoteByDate.get(l.date);
    return !r || l.updatedAt > r.updatedAt;
  });
  await upsertChunked(
    api,
    'journal_entries',
    localNewer.map((e) => journalToCloud(userId, e)),
    'user_id,date',
  );
  result.pushed.journal = localNewer.length;

  // 5. Profile: newest side wins.
  const [cloudProfileRow] = await api.select<CloudProfile>('profiles');
  const local = profile.get();
  const cloudUpdated = cloudProfileRow ? Date.parse(cloudProfileRow.updated_at) : 0;
  if (cloudProfileRow && (!local || cloudUpdated > (local.updatedAt ?? 0))) {
    await profile.set({ ...profileFromCloud(cloudProfileRow), updatedAt: cloudUpdated });
    result.pulled.profile = true;
  } else if (local && (local.updatedAt ?? 0) > cloudUpdated) {
    await api.upsert('profiles', [profileToCloud(userId, local, local.updatedAt)], 'user_id');
    result.pushed.profile = true;
  }

  // 6. Nutrition: food log and custom foods, merged both ways by updated_at (deletes are soft, so they sync too).
  try {
    const counts = await syncNutrition(api, new NutritionRepo(repo.db), userId);
    result.pushed.food = counts.pushed;
    result.pulled.food = counts.pulled;
  } catch (e) {
    result.foodError = e instanceof Error ? e.message : String(e);
  }

  const newest = repo.db.all<{ t: number | null }>('SELECT MAX(computed_at) AS t FROM daily_metrics')[0]?.t ?? 0;
  result.state = { pushedAt: Math.max(state.pushedAt, newest) };
  return result;
}

/** Last-writer-wins merge of rows keyed by id. Returns the local rows to push. */
function mergeById<T extends { id: string; updatedAt: number }>(local: T[], remote: T[], put: (r: T) => void) {
  const localById = new Map(local.map((x) => [x.id, x]));
  const remoteById = new Map(remote.map((x) => [x.id, x]));
  let pulled = 0;
  for (const r of remote) {
    const l = localById.get(r.id);
    if (!l || r.updatedAt > l.updatedAt) {
      put(r);
      pulled++;
    }
  }
  const toPush = local.filter((l) => {
    const r = remoteById.get(l.id);
    return !r || l.updatedAt > r.updatedAt;
  });
  return { pulled, toPush };
}

export async function syncNutrition(api: CloudApi, nutrition: NutritionRepo, userId: string) {
  const entries = mergeById(
    nutrition.allEntries(),
    (await api.select<CloudFoodEntry>('food_entries')).map(foodEntryFromCloud),
    (e) => nutrition.putEntry(e),
  );
  await upsertChunked(
    api,
    'food_entries',
    entries.toPush.map((e) => foodEntryToCloud(userId, e)),
    'user_id,id',
  );
  const foods = mergeById(
    nutrition.customFoods(),
    (await api.select<CloudCustomFood>('custom_foods')).map(customFoodFromCloud),
    (f) => nutrition.upsertFood(f),
  );
  await upsertChunked(
    api,
    'custom_foods',
    foods.toPush.map((f) => customFoodToCloud(userId, f)),
    'user_id,id',
  );
  return { pushed: entries.toPush.length + foods.toPush.length, pulled: entries.pulled + foods.pulled };
}
