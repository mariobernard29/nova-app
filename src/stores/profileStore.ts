/** User profile (onboarding). Stored locally; used for HR zones (age), sleep need (goal) and the band's 0x0A prefs. */
import { create } from 'zustand';

import { kv } from '@/lib/kv';

export interface Profile {
  name?: string;
  birthYear: number;
  sex: 'male' | 'female' | 'other';
  heightCm: number;
  weightKg: number;
  /** Personal sleep goal; also the base of the sleep need. */
  sleepGoalMin: number;
  stepsGoal: number;
}

const KEY = 'profile.v1';

export const ageOf = (p: Profile, now = new Date()) => now.getFullYear() - p.birthYear;

interface ProfileState {
  loaded: boolean;
  profile: Profile | null;
  load(): Promise<Profile | null>;
  save(p: Profile): Promise<void>;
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
  async save(p) {
    await kv.set(KEY, JSON.stringify(p));
    set({ profile: p, loaded: true });
  },
}));
