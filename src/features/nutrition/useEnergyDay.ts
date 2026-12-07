import { NutritionRepo } from '@/db/nutritionRepo';
import { useHealthData } from '@/features/scores/useHealthData';
import { addDays, localTimeMs, toSec } from '@/lib/dates';
import { energyDay, type EnergyDay } from '@/nutrition/energy';
import type { FoodEntry, Nutrients } from '@/nutrition/types';
import { useNutrition } from '@/stores/nutritionStore';
import { ageOf, useProfile } from '@/stores/profileStore';

export interface NutritionDay {
  entries: FoodEntry[];
  totals: Nutrients;
  /** null until the profile exists. */
  energy: EnergyDay | null;
  /** Band active kcal for the day (null = no activity data). */
  activeKcal: number | null;
}

/** Food log + energy balance for a local date; refreshes after food edits and band syncs. */
export function useNutritionDay(date: string) {
  const version = useNutrition((s) => s.version);
  const profile = useProfile((s) => s.profile);
  return useHealthData<NutritionDay>(
    (repo) => {
      const n = new NutritionRepo(repo.db);
      const entries = n.entriesOn(date);
      const totals = n.totalsOn(date);
      const act = repo.activityTotals(toSec(localTimeMs(date)), toSec(localTimeMs(addDays(date, 1))));
      const activeKcal = act.kcal ?? null;
      const energy = profile
        ? energyDay({
            profile: { weightKg: profile.weightKg, heightCm: profile.heightCm, age: ageOf(profile), sex: profile.sex },
            date,
            now: new Date(),
            activeKcal,
            consumedKcal: totals.kcal,
            goal: profile.weightGoal ?? 'maintain',
            rateKgWeek: profile.goalRateKgWeek ?? 0.5,
          })
        : null;
      return { entries, totals, energy, activeKcal };
    },
    [date, version, profile],
  );
}

/** Meal suggested for the current time of day. */
export function defaultMeal(now = new Date()): FoodEntry['meal'] {
  const h = now.getHours();
  if (h < 11) return 'breakfast';
  if (h < 17) return 'lunch';
  if (h < 22) return 'dinner';
  return 'snack';
}

export const fmtKcal = (v: number) => Math.round(v).toLocaleString('es');
