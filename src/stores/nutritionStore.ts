/** Bumps after every food-log change so nutrition screens re-read the DB (sync bumps dataVersion separately). */
import { create } from 'zustand';

export const useNutrition = create<{ version: number; bump(): void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
