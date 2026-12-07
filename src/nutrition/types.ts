/** Nutrition domain types. Values are per 100 g (or 100 ml for drinks, treated as grams). */
export type FoodSource = 'off' | 'generic' | 'custom';
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEALS: { key: Meal; label: string }[] = [
  { key: 'breakfast', label: 'Desayuno' },
  { key: 'lunch', label: 'Comida' },
  { key: 'dinner', label: 'Cena' },
  { key: 'snack', label: 'Snacks' },
];

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface Food {
  id: string;
  source: FoodSource;
  barcode: string | null;
  name: string;
  brand: string | null;
  /** Per 100 g. */
  per100: Nutrients & { fiber: number | null };
  /** A natural portion ("1 pieza", "1 lata"), if known. */
  serving: { grams: number; label: string } | null;
  /** Unix seconds. */
  updatedAt: number;
}

export interface FoodEntry extends Nutrients {
  id: string;
  date: string; // local YYYY-MM-DD
  meal: Meal;
  foodId: string | null;
  name: string;
  grams: number;
  /** Unix seconds. */
  loggedAt: number;
  updatedAt: number;
  deleted: boolean;
}

export type WeightGoal = 'lose' | 'maintain' | 'gain';
