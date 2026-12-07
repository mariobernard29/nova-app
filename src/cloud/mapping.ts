/**
 * Local ⇄ cloud row mapping (pure; unit-tested). Only aggregates leave the phone (docs/PLAN.md §3.5):
 * daily scores, per-night sleep summaries without segments, journal, profile.
 */
import type { SleepNight } from '@/db/healthRepo';
import type { JournalEntry } from '@/db/journalRepo';
import type { DailyMetricsRow } from '@/db/metricsRepo';
import type { Food, FoodEntry } from '@/nutrition/types';
import type { Profile } from '@/stores/profileStore';

const iso = (sec: number) => new Date(sec * 1000).toISOString();
const sec = (isoStr: string) => Math.floor(Date.parse(isoStr) / 1000);

export type CloudDailyMetrics = Omit<DailyMetricsRow, 'device_id' | 'computed_at'> & { user_id: string; computed_at: string };

export function dailyToCloud(userId: string, r: DailyMetricsRow): CloudDailyMetrics {
  const { device_id: _device, computed_at, ...rest } = r;
  return { ...rest, user_id: userId, computed_at: iso(computed_at) };
}

export function dailyFromCloud(r: CloudDailyMetrics): DailyMetricsRow {
  const { user_id: _user, computed_at, ...rest } = r;
  return { ...rest, device_id: null, computed_at: sec(computed_at) };
}

export interface CloudSleepSummary {
  user_id: string;
  night_of: string;
  start_at: string;
  end_at: string;
  asleep_min: number;
  in_bed_min: number;
  light_min: number;
  deep_min: number;
  rem_min: number;
  awake_min: number;
  efficiency: number | null;
}

export function sleepToCloud(userId: string, n: SleepNight): CloudSleepSummary {
  const by = { light: 0, deep: 0, rem: 0, awake: 0, unknown: 0 };
  for (const s of n.segments) by[s.stage] += s.minutes;
  const asleep = by.light + by.deep + by.rem + by.unknown;
  const inBed = Math.max(1, Math.round((n.endTs - n.startTs) / 60));
  return {
    user_id: userId,
    night_of: n.nightOf,
    start_at: iso(n.startTs),
    end_at: iso(n.endTs),
    asleep_min: asleep,
    in_bed_min: inBed,
    light_min: by.light + by.unknown,
    deep_min: by.deep,
    rem_min: by.rem,
    awake_min: by.awake,
    efficiency: Math.round((asleep / inBed) * 1000) / 1000,
  };
}

export interface CloudJournal {
  user_id: string;
  date: string;
  mood: number | null;
  notes: string;
  habits: string[];
  updated_at: string;
}

export const journalToCloud = (userId: string, e: JournalEntry): CloudJournal => ({
  user_id: userId,
  date: e.date,
  mood: e.mood,
  notes: e.notes,
  habits: e.habits,
  updated_at: iso(e.updatedAt),
});

export const journalFromCloud = (r: CloudJournal): JournalEntry => ({
  date: r.date,
  mood: (r.mood as JournalEntry['mood']) ?? null,
  notes: r.notes ?? '',
  habits: (r.habits ?? []) as JournalEntry['habits'],
  updatedAt: sec(r.updated_at),
});

/** Last-writer-wins: the cloud copy replaces the local one only when it is strictly newer. */
export const cloudWins = (local: JournalEntry | null, cloud: JournalEntry) => !local || cloud.updatedAt > local.updatedAt;

export interface CloudProfile {
  user_id: string;
  birth_year: number;
  sex: Profile['sex'];
  height_cm: number;
  weight_kg: number;
  sleep_goal_min: number;
  steps_goal: number;
  weight_goal?: Profile['weightGoal'] | null;
  goal_rate_kg_week?: number | string | null;
  updated_at: string;
}

export const profileToCloud = (userId: string, p: Profile, updatedAt = Date.now()): CloudProfile => ({
  user_id: userId,
  birth_year: p.birthYear,
  sex: p.sex,
  height_cm: p.heightCm,
  weight_kg: p.weightKg,
  sleep_goal_min: p.sleepGoalMin,
  steps_goal: p.stepsGoal,
  weight_goal: p.weightGoal ?? 'maintain',
  goal_rate_kg_week: p.goalRateKgWeek ?? 0.5,
  updated_at: new Date(updatedAt).toISOString(),
});

export const profileFromCloud = (r: CloudProfile): Profile => ({
  birthYear: r.birth_year,
  sex: r.sex,
  heightCm: r.height_cm,
  weightKg: Number(r.weight_kg),
  sleepGoalMin: r.sleep_goal_min,
  stepsGoal: r.steps_goal,
  ...(r.weight_goal ? { weightGoal: r.weight_goal } : {}),
  ...(r.goal_rate_kg_week != null ? { goalRateKgWeek: Number(r.goal_rate_kg_week) } : {}),
});

// ---------------------------------------------------------------- nutrition (last writer wins by updated_at)
export interface CloudFoodEntry {
  user_id: string;
  id: string;
  date: string;
  meal: FoodEntry['meal'];
  food_id: string | null;
  name: string;
  grams: number | string;
  kcal: number | string;
  protein: number | string;
  carbs: number | string;
  fat: number | string;
  logged_at: string;
  updated_at: string;
  deleted: boolean;
}

export const foodEntryToCloud = (userId: string, e: FoodEntry): CloudFoodEntry => ({
  user_id: userId,
  id: e.id,
  date: e.date,
  meal: e.meal,
  food_id: e.foodId,
  name: e.name,
  grams: e.grams,
  kcal: e.kcal,
  protein: e.protein,
  carbs: e.carbs,
  fat: e.fat,
  logged_at: iso(e.loggedAt),
  updated_at: iso(e.updatedAt),
  deleted: e.deleted,
});

export const foodEntryFromCloud = (r: CloudFoodEntry): FoodEntry => ({
  id: r.id,
  date: r.date,
  meal: r.meal,
  foodId: r.food_id,
  name: r.name,
  grams: Number(r.grams),
  kcal: Number(r.kcal),
  protein: Number(r.protein),
  carbs: Number(r.carbs),
  fat: Number(r.fat),
  loggedAt: sec(r.logged_at),
  updatedAt: sec(r.updated_at),
  deleted: r.deleted,
});

export interface CloudCustomFood {
  user_id: string;
  id: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  kcal_100g: number | string;
  protein_100g: number | string;
  carbs_100g: number | string;
  fat_100g: number | string;
  fiber_100g: number | string | null;
  serving_g: number | string | null;
  serving_label: string | null;
  updated_at: string;
}

export const customFoodToCloud = (userId: string, f: Food): CloudCustomFood => ({
  user_id: userId,
  id: f.id,
  barcode: f.barcode,
  name: f.name,
  brand: f.brand,
  kcal_100g: f.per100.kcal,
  protein_100g: f.per100.protein,
  carbs_100g: f.per100.carbs,
  fat_100g: f.per100.fat,
  fiber_100g: f.per100.fiber,
  serving_g: f.serving?.grams ?? null,
  serving_label: f.serving?.label ?? null,
  updated_at: iso(f.updatedAt),
});

const numOrNull = (v: number | string | null) => (v === null ? null : Number(v));

export const customFoodFromCloud = (r: CloudCustomFood): Food => ({
  id: r.id,
  source: 'custom',
  barcode: r.barcode,
  name: r.name,
  brand: r.brand,
  per100: {
    kcal: Number(r.kcal_100g),
    protein: Number(r.protein_100g),
    carbs: Number(r.carbs_100g),
    fat: Number(r.fat_100g),
    fiber: numOrNull(r.fiber_100g),
  },
  serving: r.serving_g !== null ? { grams: Number(r.serving_g), label: r.serving_label ?? `${r.serving_g} g` } : null,
  updatedAt: sec(r.updated_at),
});
