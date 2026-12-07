import { router, type Href } from 'expo-router';

import type { Meal } from '@/nutrition/types';

/** Typed routes don't know the new screens until the next type generation, hence the casts. */
const go = (pathname: string, params: Record<string, string>, replace = false) =>
  (replace ? router.replace : router.push)({ pathname, params } as unknown as Href);

export const openSearch = (date: string, meal: Meal) => go('/food-search', { date, meal });
export const openScan = (date: string, meal: Meal) => go('/food-scan', { date, meal });
export const openFood = (foodId: string, date: string, meal: Meal, replace = false) =>
  go('/food/[id]', { id: foodId, date, meal }, replace);
export const openEntry = (entryId: string, foodId: string | null) => go('/food/[id]', { id: foodId ?? 'none', entry: entryId });
export const openCustom = (date: string, meal: Meal, barcode?: string, replace = false) =>
  go('/food-custom', barcode ? { date, meal, barcode } : { date, meal }, replace);

/** Back to the Comida tab after saving (pops the add-food screens). */
export const backToLog = () => router.dismissTo('/food' as Href);
