import type { Food, Nutrients } from './types';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Nutrients of `grams` of a food (values are per 100 g). */
export function portion(food: Pick<Food, 'per100'>, grams: number): Nutrients {
  const f = Math.max(0, grams) / 100;
  return {
    kcal: Math.round(food.per100.kcal * f),
    protein: r1(food.per100.protein * f),
    carbs: r1(food.per100.carbs * f),
    fat: r1(food.per100.fat * f),
  };
}

export function sumNutrients(items: Nutrients[]): Nutrients {
  const t = items.reduce(
    (a, x) => ({ kcal: a.kcal + x.kcal, protein: a.protein + x.protein, carbs: a.carbs + x.carbs, fat: a.fat + x.fat }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
  return { kcal: Math.round(t.kcal), protein: r1(t.protein), carbs: r1(t.carbs), fat: r1(t.fat) };
}

/** Share of energy from each macro (4 / 4 / 9 kcal per g), 0–1; null when there is nothing logged. */
export function macroSplit(n: Nutrients): { protein: number; carbs: number; fat: number } | null {
  const p = n.protein * 4;
  const c = n.carbs * 4;
  const f = n.fat * 9;
  const total = p + c + f;
  return total > 0 ? { protein: p / total, carbs: c / total, fat: f / total } : null;
}

export const KJ_PER_KCAL = 4.184;
