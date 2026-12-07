/**
 * Energy balance: intake (food log) vs expenditure (basal metabolism + the band's active calories).
 *
 * - BMR: Mifflin–St Jeor. 'other' uses the midpoint of the male/female constants.
 * - The band's kcal are *active* calories (movement only; ~0.05 kcal per step on the Y25), so the day's
 *   expenditure is BMR + active. No "activity factor" is applied on top: that would count movement twice.
 * - Digesting food costs ~10 % of what you eat (thermic effect, TEF), added to the expenditure.
 * - Today's BMR is prorated by the fraction of the day elapsed ("burned so far"); the goal uses the whole
 *   day's BMR plus the active calories so far, so it rises as you move.
 * Estimates for wellbeing, not medical advice.
 */
import type { WeightGoal } from './types';

export interface BodyProfile {
  weightKg: number;
  heightCm: number;
  age: number;
  sex: 'male' | 'female' | 'other';
}

const SEX_CONST = { male: 5, female: -161, other: -78 } as const;

export function bmr(p: BodyProfile): number {
  return Math.round(10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + SEX_CONST[p.sex]);
}

/** Fraction of `date` (local) that has elapsed at `now`: 1 for past days, 0 for future ones. */
export function dayFraction(date: string, now: Date): number {
  const [y, m, d] = date.split('-').map(Number);
  const start = new Date(y, m - 1, d).getTime();
  const end = new Date(y, m - 1, d + 1).getTime();
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}

/** Thermic effect of food: share of intake spent digesting it. */
export const TEF = 0.1;

/** ~7,700 kcal per kg of body weight. */
export const KCAL_PER_KG = 7700;

/** Daily kcal offset for a weight goal (negative = deficit). */
export function goalOffset(goal: WeightGoal, rateKgWeek: number): number {
  if (goal === 'maintain') return 0;
  const daily = Math.round((Math.abs(rateKgWeek) * KCAL_PER_KG) / 7);
  return goal === 'lose' ? -daily : daily;
}

/** Lowest intake target the app will suggest. */
export function intakeFloor(p: BodyProfile): number {
  return Math.max(bmr(p), p.sex === 'female' ? 1200 : 1500);
}

export interface EnergyDay {
  bmr: number;
  /** BMR burned so far (whole day for past dates). */
  basal: number;
  active: number;
  /** Thermic effect of what was eaten. */
  tef: number;
  /** basal + active + tef: burned so far. */
  burned: number;
  /** Whole-day BMR + active so far + tef. */
  projected: number;
  consumed: number;
  /** consumed − burned (negative = deficit so far). */
  balance: number;
  /** Suggested intake for the day, and whether the safety floor raised it. */
  target: number;
  floored: boolean;
  /** target − consumed. */
  remaining: number;
}

export function energyDay(i: {
  profile: BodyProfile;
  date: string;
  now: Date;
  activeKcal: number | null;
  consumedKcal: number;
  goal: WeightGoal;
  rateKgWeek: number;
}): EnergyDay {
  const b = bmr(i.profile);
  const basal = Math.round(b * dayFraction(i.date, i.now));
  const active = Math.round(i.activeKcal ?? 0);
  const consumed = Math.round(i.consumedKcal);
  const tef = Math.round(consumed * TEF);
  const burned = basal + active + tef;
  const projected = b + active + tef;
  // Eating the target also burns its TEF: target = BMR + active + TEF·target + offset.
  const raw = Math.round((b + active + goalOffset(i.goal, i.rateKgWeek)) / (1 - TEF));
  const floor = i.goal === 'lose' ? intakeFloor(i.profile) : 0;
  const target = Math.max(raw, floor);
  return {
    bmr: b,
    basal,
    active,
    tef,
    burned,
    projected,
    consumed,
    balance: consumed - burned,
    target,
    floored: target > raw,
    remaining: target - consumed,
  };
}
