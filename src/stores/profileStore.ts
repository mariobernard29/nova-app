/** User profile (onboarding). Stored locally; used for HR zones (age), sleep need (goal) and the band's 0x0A prefs. */
import { create } from 'zustand';

import { kv } from '@/lib/kv';
import type { WeightGoal } from '@/nutrition/types';

export interface Profile {
  name?: string;
  birthYear: number;
  sex: 'male' | 'female' | 'other';
  heightCm: number;
  weightKg: number;
  /** Personal sleep goal; also the base of the sleep need. */
  sleepGoalMin: number;
  stepsGoal: number;
  /** Nutrition: weight goal and pace (kg/week). Absent = maintain. */
  weightGoal?: WeightGoal;
  goalRateKgWeek?: number;
  /** ms epoch of the last local edit (cloud last-writer-wins). */
  updatedAt?: number;
}

const KEY = 'profile.v1';

export const ageOf = (p: Profile, now = new Date()) => now.getFullYear() - p.birthYear;

interface ProfileState {
  loaded: boolean;
  profile: Profile | null;
  load(): Promise<Profile | null>;
  save(p: Profile, opts?: { keepTimestamp?: boolean }): Promise<void>;
}

let loading: Promise<Profile | null> | null = null;

export const useProfile = create<ProfileState>((set) => ({
  loaded: false,
  profile: null,
  load() {
    loading ??= kv.get(KEY).then((raw) => {
      const profile = raw ? (JSON.parse(raw) as Profile) : null;
      set({ profile, loaded: true });
      return profile;
    });
    return loading;
  },
  async save(p, opts?: { keepTimestamp?: boolean }) {
    const next = opts?.keepTimestamp ? p : { ...p, updatedAt: Date.now() };
    await kv.set(KEY, JSON.stringify(next));
    set({ profile: next, loaded: true });
  },
}));
