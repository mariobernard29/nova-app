import { describe, expect, it } from 'vitest';

import { migratedDb } from '@/db/__tests__/nodeSql';
import { NutritionRepo } from '@/db/nutritionRepo';

import { bmr, dayFraction, energyDay, goalOffset, intakeFloor } from '../energy';
import { GENERIC_FOODS, searchGeneric } from '../genericFoods';
import { foodFromOff, lookupBarcode, normalizeBarcode } from '../openFoodFacts';
import { macroSplit, portion, sumNutrients } from '../portion';

const male = { weightKg: 80, heightCm: 178, age: 30, sex: 'male' as const };
const female = { weightKg: 60, heightCm: 165, age: 30, sex: 'female' as const };

describe('portion & totals', () => {
  const tortilla = GENERIC_FOODS.find((f) => f.id === 'gen:tortilla-maiz')!;
  it('scales per-100 g values', () => {
    expect(portion(tortilla, 60)).toEqual({ kcal: 131, protein: 3.4, carbs: 26.8, fat: 1.7 });
    expect(portion(tortilla, -5).kcal).toBe(0);
  });
  it('sums and splits macros', () => {
    const t = sumNutrients([portion(tortilla, 60), { kcal: 100, protein: 10, carbs: 0, fat: 6 }]);
    expect(t.kcal).toBe(231);
    const split = macroSplit({ kcal: 0, protein: 25, carbs: 50, fat: 0 })!;
    expect(split.protein).toBeCloseTo(1 / 3);
    expect(macroSplit({ kcal: 0, protein: 0, carbs: 0, fat: 0 })).toBeNull();
  });
});

describe('generic foods', () => {
  it('searches without accents and by synonyms', () => {
    expect(searchGeneric('tortilla').map((f) => f.id)).toContain('gen:tortilla-maiz');
    expect(searchGeneric('platano')[0].name).toBe('Plátano');
    expect(searchGeneric('coca').map((f) => f.id)).toContain('gen:refresco');
    expect(searchGeneric('')).toEqual([]);
  });
  it('has sane, unique rows', () => {
    expect(new Set(GENERIC_FOODS.map((f) => f.id)).size).toBe(GENERIC_FOODS.length);
    for (const f of GENERIC_FOODS) {
      const { kcal, protein, carbs, fat } = f.per100;
      // Energy roughly consistent with Atwater factors (alcohol excluded).
      if (!/cerveza|vino|tequila/.test(f.id))
        expect(Math.abs(protein * 4 + carbs * 4 + fat * 9 - kcal)).toBeLessThan(Math.max(25, kcal * 0.2));
      expect(f.serving!.grams).toBeGreaterThan(0);
    }
  });
});

describe('energy balance', () => {
  it('Mifflin–St Jeor BMR', () => {
    expect(bmr(male)).toBe(1768); // 800 + 1112.5 − 150 + 5
    expect(bmr(female)).toBe(1320); // 600 + 1031.25 − 150 − 161
  });
  it('prorates today and counts past days whole', () => {
    expect(dayFraction('2026-12-07', new Date(2026, 11, 7, 12, 0))).toBeCloseTo(0.5);
    expect(dayFraction('2026-12-06', new Date(2026, 11, 7, 12, 0))).toBe(1);
    expect(dayFraction('2026-12-08', new Date(2026, 11, 7, 12, 0))).toBe(0);
  });
  it('goal offsets', () => {
    expect(goalOffset('lose', 0.5)).toBe(-550);
    expect(goalOffset('gain', 0.25)).toBe(275);
    expect(goalOffset('maintain', 0.5)).toBe(0);
  });
  it('balance = consumed − (prorated BMR + active + TEF)', () => {
    const d = energyDay({
      profile: male,
      date: '2026-12-07',
      now: new Date(2026, 11, 7, 18, 0),
      activeKcal: 420,
      consumedKcal: 1500,
      goal: 'lose',
      rateKgWeek: 0.5,
    });
    expect(d.basal).toBe(1326); // 1768 × 0.75
    expect(d.tef).toBe(150);
    expect(d.burned).toBe(1896);
    expect(d.balance).toBe(-396);
    expect(d.projected).toBe(2338);
    expect(d.target).toBe(1820); // (1768 + 420 − 550) / 0.9
    expect(d.floored).toBe(false);
    expect(d.remaining).toBe(320);
  });
  it('safety floor', () => {
    expect(intakeFloor(female)).toBe(1320);
    expect(intakeFloor({ ...female, weightKg: 45, heightCm: 150, age: 60 })).toBe(1200);
    const d = energyDay({
      profile: male,
      date: '2026-12-06',
      now: new Date(2026, 11, 7),
      activeKcal: 900,
      consumedKcal: 0,
      goal: 'lose',
      rateKgWeek: 0.5,
    });
    expect(d.target).toBe(2353); // (1768 + 900 − 550) / 0.9
    expect(d.floored).toBe(false);
    const sedentary = energyDay({
      profile: male,
      date: '2026-12-06',
      now: new Date(2026, 11, 7),
      activeKcal: 0,
      consumedKcal: 0,
      goal: 'lose',
      rateKgWeek: 0.5,
    });
    expect(sedentary.target).toBe(1768); // 1353 → raised to BMR
    expect(sedentary.floored).toBe(true);
  });
});

describe('Open Food Facts', () => {
  const coke = {
    code: '7501055300075',
    product_name: 'Coca-Cola',
    brands: 'Coca-Cola, The Coca-Cola Company',
    serving_size: '600 ml',
    serving_quantity: 600,
    nutriments: { 'energy-kcal_100g': 42, carbohydrates_100g: 10.6, proteins_100g: 0, fat_100g: 0 },
  };
  it('maps products, converting kJ when kcal is missing', () => {
    const f = foodFromOff(coke)!;
    expect(f).toMatchObject({ id: 'off:7501055300075', brand: 'Coca-Cola', serving: { grams: 600, label: '600 ml' } });
    expect(portion(f, 600).kcal).toBe(252);
    const kj = foodFromOff({ ...coke, nutriments: { energy_100g: 418.4 } })!;
    expect(kj.per100.kcal).toBe(100);
    expect(foodFromOff({ ...coke, nutriments: {} })).toBeNull();
  });
  it('normalizes UPC-A to EAN-13', () => {
    expect(normalizeBarcode('012345678905')).toBe('0012345678905');
    expect(normalizeBarcode('7501055300075')).toBe('7501055300075');
  });
  it('lookup handles found / not found / offline', async () => {
    const ok = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: 1, product: coke }),
    })) as unknown as typeof fetch;
    expect((await lookupBarcode('7501055300075', ok)).status).toBe('found');
    const missing = (async () => ({ ok: true, status: 200, json: async () => ({ status: 0 }) })) as unknown as typeof fetch;
    expect((await lookupBarcode('1', missing)).status).toBe('not_found');
    const offline = (async () => {
      throw new Error('Network request failed');
    }) as unknown as typeof fetch;
    expect((await lookupBarcode('1', offline)).status).toBe('error');
  });
});

describe('NutritionRepo', () => {
  it('logs, edits, soft-deletes and totals entries', () => {
    const repo = new NutritionRepo(migratedDb());
    const egg = GENERIC_FOODS.find((f) => f.id === 'gen:huevo')!;
    repo.upsertFood(egg);
    const e = repo.addEntry(
      { id: 'a', date: '2026-12-07', meal: 'breakfast', foodId: egg.id, name: egg.name, grams: 100, ...portion(egg, 100) },
      100,
    );
    repo.addEntry(
      {
        id: 'b',
        date: '2026-12-07',
        meal: 'lunch',
        foodId: null,
        name: 'Otro',
        grams: 50,
        kcal: 200,
        protein: 1,
        carbs: 2,
        fat: 3,
      },
      101,
    );
    expect(repo.totalsOn('2026-12-07').kcal).toBe(343);
    repo.updateEntry('a', { grams: 50, ...portion(egg, 50) }, 200);
    expect(repo.entry('a')!.kcal).toBe(72);
    repo.softDelete('b', 300);
    expect(repo.entriesOn('2026-12-07').map((x) => x.id)).toEqual(['a']);
    expect(repo.allEntries()).toHaveLength(2);
    expect(repo.recentFoods()[0].id).toBe(egg.id);
    expect(repo.lastGrams(egg.id)).toBe(50);
    expect(e.loggedAt).toBe(100);
  });
  it('prefers the custom label for a barcode', () => {
    const repo = new NutritionRepo(migratedDb());
    const off = foodFromOff({ code: '123', product_name: 'X', nutriments: { 'energy-kcal_100g': 100 } }, 10)!;
    repo.upsertFood(off);
    repo.upsertFood({ ...off, id: 'custom:1', source: 'custom', per100: { ...off.per100, kcal: 150 } });
    expect(repo.foodByBarcode('123')!.per100.kcal).toBe(150);
    expect(repo.customFoods()).toHaveLength(1);
  });
});
