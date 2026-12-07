/** Food catalog cache and food log (SQLite). Pure TS over SqlDb: tested with node:sqlite. */
import { sumNutrients } from '@/nutrition/portion';
import type { Food, FoodEntry, Meal, Nutrients } from '@/nutrition/types';

import { first, type SqlDb } from './sql';

interface FoodRow {
  id: string;
  source: Food['source'];
  barcode: string | null;
  name: string;
  brand: string | null;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number | null;
  serving_g: number | null;
  serving_label: string | null;
  updated_at: number;
}

interface EntryRow {
  id: string;
  date: string;
  meal: Meal;
  food_id: string | null;
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  logged_at: number;
  updated_at: number;
  deleted: number;
}

const foodOf = (r: FoodRow): Food => ({
  id: r.id,
  source: r.source,
  barcode: r.barcode,
  name: r.name,
  brand: r.brand,
  per100: { kcal: r.kcal_100g, protein: r.protein_100g, carbs: r.carbs_100g, fat: r.fat_100g, fiber: r.fiber_100g },
  serving: r.serving_g ? { grams: r.serving_g, label: r.serving_label ?? `${r.serving_g} g` } : null,
  updatedAt: r.updated_at,
});

const entryOf = (r: EntryRow): FoodEntry => ({
  id: r.id,
  date: r.date,
  meal: r.meal,
  foodId: r.food_id,
  name: r.name,
  grams: r.grams,
  kcal: r.kcal,
  protein: r.protein,
  carbs: r.carbs,
  fat: r.fat,
  loggedAt: r.logged_at,
  updatedAt: r.updated_at,
  deleted: r.deleted === 1,
});

const nowSec = () => Math.floor(Date.now() / 1000);

export class NutritionRepo {
  constructor(readonly db: SqlDb) {}

  // ------------------------------------------------------------- foods
  upsertFood(f: Food) {
    this.db.run(
      `INSERT INTO foods (id, source, barcode, name, brand, kcal_100g, protein_100g, carbs_100g, fat_100g, fiber_100g, serving_g, serving_label, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET source = excluded.source, barcode = excluded.barcode, name = excluded.name, brand = excluded.brand,
         kcal_100g = excluded.kcal_100g, protein_100g = excluded.protein_100g, carbs_100g = excluded.carbs_100g, fat_100g = excluded.fat_100g,
         fiber_100g = excluded.fiber_100g, serving_g = excluded.serving_g, serving_label = excluded.serving_label, updated_at = excluded.updated_at`,
      [
        f.id,
        f.source,
        f.barcode,
        f.name,
        f.brand,
        f.per100.kcal,
        f.per100.protein,
        f.per100.carbs,
        f.per100.fat,
        f.per100.fiber,
        f.serving?.grams ?? null,
        f.serving?.label ?? null,
        f.updatedAt,
      ],
    );
  }

  food(id: string): Food | null {
    const r = first<FoodRow>(this.db, 'SELECT * FROM foods WHERE id = ?', [id]);
    return r ? foodOf(r) : null;
  }

  /** A cached food for a barcode; the user's own label wins over Open Food Facts. */
  foodByBarcode(barcode: string): Food | null {
    const r = first<FoodRow>(
      this.db,
      "SELECT * FROM foods WHERE barcode = ? ORDER BY CASE source WHEN 'custom' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1",
      [barcode],
    );
    return r ? foodOf(r) : null;
  }

  customFoods(): Food[] {
    return this.db.all<FoodRow>("SELECT * FROM foods WHERE source = 'custom' ORDER BY name").map(foodOf);
  }

  /** Cached foods whose name or brand contains the text (accents as typed). */
  searchCached(text: string, limit = 20): Food[] {
    const q = `%${text.trim()}%`;
    return this.db
      .all<FoodRow>('SELECT * FROM foods WHERE name LIKE ? OR brand LIKE ? ORDER BY updated_at DESC LIMIT ?', [q, q, limit])
      .map(foodOf);
  }

  /** Foods logged most recently (distinct), for quick re-logging. */
  recentFoods(limit = 15): Food[] {
    return this.db
      .all<FoodRow>(
        `SELECT f.* FROM foods f JOIN (
           SELECT food_id, MAX(logged_at) AS t FROM food_entries WHERE deleted = 0 AND food_id IS NOT NULL GROUP BY food_id
         ) e ON e.food_id = f.id ORDER BY e.t DESC LIMIT ?`,
        [limit],
      )
      .map(foodOf);
  }

  /** Grams last used for a food (to prefill the portion). */
  lastGrams(foodId: string): number | null {
    return (
      first<{ grams: number }>(
        this.db,
        'SELECT grams FROM food_entries WHERE food_id = ? AND deleted = 0 ORDER BY logged_at DESC LIMIT 1',
        [foodId],
      )?.grams ?? null
    );
  }

  // ------------------------------------------------------------- entries
  /** Inserts or replaces an entry as given (keeps its timestamps: also used for cloud restore). */
  putEntry(e: FoodEntry) {
    this.db.run(
      `INSERT INTO food_entries (id, date, meal, food_id, name, grams, kcal, protein, carbs, fat, logged_at, updated_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET date = excluded.date, meal = excluded.meal, food_id = excluded.food_id, name = excluded.name,
         grams = excluded.grams, kcal = excluded.kcal, protein = excluded.protein, carbs = excluded.carbs, fat = excluded.fat,
         logged_at = excluded.logged_at, updated_at = excluded.updated_at, deleted = excluded.deleted`,
      [
        e.id,
        e.date,
        e.meal,
        e.foodId,
        e.name,
        e.grams,
        e.kcal,
        e.protein,
        e.carbs,
        e.fat,
        e.loggedAt,
        e.updatedAt,
        e.deleted ? 1 : 0,
      ],
    );
  }

  addEntry(e: Omit<FoodEntry, 'loggedAt' | 'updatedAt' | 'deleted'>, now = nowSec()): FoodEntry {
    const full: FoodEntry = { ...e, loggedAt: now, updatedAt: now, deleted: false };
    this.putEntry(full);
    return full;
  }

  updateEntry(id: string, patch: Partial<Pick<FoodEntry, 'meal' | 'grams' | 'date'> & Nutrients>, now = nowSec()) {
    const cur = this.entry(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, updatedAt: now };
    this.putEntry(next);
    return next;
  }

  softDelete(id: string, now = nowSec()) {
    this.db.run('UPDATE food_entries SET deleted = 1, updated_at = ? WHERE id = ?', [now, id]);
  }

  entry(id: string): FoodEntry | null {
    const r = first<EntryRow>(this.db, 'SELECT * FROM food_entries WHERE id = ?', [id]);
    return r ? entryOf(r) : null;
  }

  entriesOn(date: string): FoodEntry[] {
    return this.db
      .all<EntryRow>('SELECT * FROM food_entries WHERE date = ? AND deleted = 0 ORDER BY logged_at', [date])
      .map(entryOf);
  }

  totalsOn(date: string): Nutrients {
    return sumNutrients(this.entriesOn(date));
  }

  /** Consumed kcal per day in [from, to] (dates with entries only). */
  kcalByDay(from: string, to: string): { date: string; kcal: number }[] {
    return this.db.all<{ date: string; kcal: number }>(
      'SELECT date, ROUND(SUM(kcal)) AS kcal FROM food_entries WHERE deleted = 0 AND date >= ? AND date <= ? GROUP BY date ORDER BY date',
      [from, to],
    );
  }

  /** Every entry including deleted ones (cloud sync). */
  allEntries(): FoodEntry[] {
    return this.db.all<EntryRow>('SELECT * FROM food_entries ORDER BY date, logged_at').map(entryOf);
  }
}
