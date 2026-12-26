/**
 * Alarms and the sleep planner (pure; unit-tested). Weekdays are 0 = Monday … 6 = Sunday, like the band.
 */
import type { BandAlarm } from '@/protocol';

export interface Clock {
  hour: number;
  minute: number;
}

export interface UserAlarm extends Clock {
  id: string;
  enabled: boolean;
  days: number[];
  label: string;
}

export interface SleepPlan {
  enabled: boolean;
  /** Latest wake-up time (the end of the smart window). */
  wake: Clock;
  days: number[];
  /** Smart wake window in minutes before `wake` (0 = wake exactly at `wake`). */
  windowMin: number;
  /** The band vibrates (on its own, silenced with its button). */
  bandAlarm: boolean;
  /** The phone rings like an alarm clock. */
  phoneSound: boolean;
  /** Reminder 30 min before the suggested bedtime. */
  bedtimeReminder: boolean;
}

export const DEFAULT_PLAN: SleepPlan = {
  enabled: false,
  wake: { hour: 7, minute: 0 },
  days: [0, 1, 2, 3, 4],
  windowMin: 30,
  bandAlarm: true,
  phoneSound: true,
  bedtimeReminder: false,
};

export const WINDOW_OPTIONS = [0, 15, 30, 45] as const;
/** Minutes it usually takes to fall asleep, added before the sleep need. */
export const FALL_ASLEEP_MIN = 15;
export const REMINDER_LEAD_MIN = 30;
export const DAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

export const weekdayOf = (d: Date) => (d.getDay() + 6) % 7;
export const toMinutes = (c: Clock) => c.hour * 60 + c.minute;
export const fromMinutes = (m: number): Clock => {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return { hour: Math.floor(x / 60), minute: x % 60 };
};
export const fmtClock = (c: Clock) => `${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;

/** Bedtime that gives `needMin` of sleep before `wake` (plus the time it takes to fall asleep). */
export function suggestedBedtime(wake: Clock, needMin: number): Clock {
  return fromMinutes(toMinutes(wake) - needMin - FALL_ASLEEP_MIN);
}

export const windowStart = (p: SleepPlan): Clock => fromMinutes(toMinutes(p.wake) - p.windowMin);

export function daysLabel(days: number[]): string {
  const s = [...new Set(days)].sort();
  if (s.length === 0) return 'Una vez';
  if (s.length === 7) return 'Todos los días';
  if (s.join() === '0,1,2,3,4') return 'Entre semana';
  if (s.join() === '5,6') return 'Fines de semana';
  return s.map((d) => DAY_SHORT[d]).join(' ');
}

/**
 * The list written to the band: the user's alarms plus the planner's latest-wake alarm (the safety net
 * that rings even if the phone is off). `skipPlanToday` removes today's planner alarm once the smart
 * wake-up already woke the user (it comes back tomorrow, on the next sync).
 */
export function bandAlarmsFor(
  alarms: UserAlarm[],
  plan: SleepPlan,
  opts: { today: number; skipPlanToday: boolean },
): BandAlarm[] {
  const out: BandAlarm[] = alarms.map((a) => ({
    enabled: a.enabled,
    hour: a.hour,
    minute: a.minute,
    days: a.days,
    label: a.label,
  }));
  if (plan.enabled && plan.bandAlarm) {
    const days = opts.skipPlanToday ? plan.days.filter((d) => d !== opts.today) : plan.days;
    if (days.length > 0) out.push({ enabled: true, hour: plan.wake.hour, minute: plan.wake.minute, days, label: 'NOVA' });
  }
  return out;
}

/** Next time (ms) at or after `from` when a clock on the given weekdays occurs (empty days = next occurrence). */
export function nextOccurrence(c: Clock, days: number[], from: Date): Date | null {
  for (let add = 0; add <= 7; add++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + add, c.hour, c.minute, 0, 0);
    if (d.getTime() <= from.getTime()) continue;
    if (days.length === 0 || days.includes(weekdayOf(d))) return d;
  }
  return null;
}

/** The next planned wake-up: when the smart window opens and the latest wake time. */
export function nextWake(p: SleepPlan, from: Date): { windowStart: Date; wake: Date } | null {
  if (!p.enabled) return null;
  // Inside the window this is still today's wake-up (its window start is then already past).
  const wake = nextOccurrence(p.wake, p.days, from);
  if (!wake) return null;
  return { windowStart: new Date(wake.getTime() - p.windowMin * 60_000), wake };
}

/** Bedtime reminders: one per planned night, on the weekday of the bedtime (the night before the wake day). */
export function bedtimeReminders(p: SleepPlan, needMin: number): { weekday: number; at: Clock }[] {
  if (!p.enabled || !p.bedtimeReminder) return [];
  const bedMin = toMinutes(p.wake) - needMin - FALL_ASLEEP_MIN - REMINDER_LEAD_MIN;
  const at = fromMinutes(bedMin);
  const shift = bedMin < 0 ? 1 : 0; // before midnight → the previous calendar day
  return p.days.map((d) => ({ weekday: (d - shift + 7) % 7, at }));
}

/** "en 7 h 20 min" style countdown. */
export function fmtIn(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(m / 60);
  if (h >= 24) return `en ${Math.floor(h / 24)} d ${h % 24} h`;
  return h > 0 ? `en ${h} h ${m % 60} min` : `en ${m} min`;
}
