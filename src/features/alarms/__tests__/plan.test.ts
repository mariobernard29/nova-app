import { describe, expect, it } from 'vitest';

import { lowBatteryAlert, NO_ALERTS } from '@/features/device/lowBattery';

import {
  bandAlarmsFor,
  bedtimeReminders,
  DEFAULT_PLAN,
  daysLabel,
  nextOccurrence,
  nextWake,
  suggestedBedtime,
  type UserAlarm,
} from '../plan';
import { lightPhaseReason, sleepingBaseline } from '../smartWake';

const plan = { ...DEFAULT_PLAN, enabled: true, wake: { hour: 6, minute: 30 }, days: [0, 1, 2, 3, 4], windowMin: 30 };
const alarm: UserAlarm = { id: 'a', enabled: true, hour: 9, minute: 0, days: [5], label: 'Gym' };

describe('sleep planner', () => {
  it('suggests a bedtime from the sleep need, across midnight', () => {
    expect(suggestedBedtime({ hour: 6, minute: 30 }, 480)).toEqual({ hour: 22, minute: 15 });
  });

  it('adds the planner alarm to the band list and can skip it today', () => {
    expect(bandAlarmsFor([alarm], plan, { today: 1, skipPlanToday: false })).toEqual([
      { enabled: true, hour: 9, minute: 0, days: [5], label: 'Gym' },
      { enabled: true, hour: 6, minute: 30, days: [0, 1, 2, 3, 4], label: 'NOVA' },
    ]);
    expect(bandAlarmsFor([], plan, { today: 1, skipPlanToday: true })[0].days).toEqual([0, 2, 3, 4]);
    expect(bandAlarmsFor([], { ...plan, bandAlarm: false }, { today: 1, skipPlanToday: false })).toEqual([]);
  });

  it('finds the next wake-up on a planned weekday', () => {
    const fri = new Date(2026, 11, 4, 23, 0); // Friday 23:00 → next is Monday
    const w = nextWake(plan, fri)!;
    expect(w.wake).toEqual(new Date(2026, 11, 7, 6, 30));
    expect(w.windowStart).toEqual(new Date(2026, 11, 7, 6, 0));
    // Inside the window it still returns today's wake-up.
    expect(nextWake(plan, new Date(2026, 11, 7, 6, 10))!.wake).toEqual(new Date(2026, 11, 7, 6, 30));
    expect(nextOccurrence({ hour: 7, minute: 0 }, [], new Date(2026, 11, 7, 8, 0))).toEqual(new Date(2026, 11, 8, 7, 0));
  });

  it('puts bedtime reminders on the night before', () => {
    const r = bedtimeReminders({ ...plan, bedtimeReminder: true }, 480);
    expect(r[0]).toEqual({ weekday: 6, at: { hour: 21, minute: 45 } }); // Monday wake → Sunday night
  });

  it('labels weekdays', () => {
    expect(daysLabel([0, 1, 2, 3, 4])).toBe('Entre semana');
    expect(daysLabel([])).toBe('Una vez');
    expect(daysLabel([2, 0])).toBe('L X');
  });
});

describe('smart wake', () => {
  const steady = Array.from({ length: 40 }, (_, i) => 52 + (i % 2));
  it('rings on movement, a raised HR or the band saying light sleep', () => {
    expect(lightPhaseReason({ liveBpm: steady, baselineBpm: 52, stepsDelta: 12 })).toBe('moving');
    expect(lightPhaseReason({ liveBpm: steady.map((b) => b + 8), baselineBpm: 52, stepsDelta: 0 })).toBe('hr_rise');
    expect(lightPhaseReason({ liveBpm: [], baselineBpm: null, stepsDelta: 0, stageNow: 'light' })).toBe('stage');
  });
  it('waits in deep, steady sleep', () => {
    expect(lightPhaseReason({ liveBpm: steady, baselineBpm: 52, stepsDelta: 0 })).toBeNull();
    expect(lightPhaseReason({ liveBpm: steady.map((b) => b + 8), baselineBpm: 52, stepsDelta: 0, stageNow: 'deep' })).toBeNull();
  });
  it('computes the sleeping baseline', () => {
    expect(sleepingBaseline([70, 60, 55, 54, 53, 52, 51, 50, 0, 58])).toBe(53);
    expect(sleepingBaseline([60, 61])).toBeNull();
  });
});

describe('low battery alerts', () => {
  it('warns once at 20 %, once more at 10 %, and re-arms after charging', () => {
    let st = NO_ALERTS;
    const step = (level: number, charging = false) => {
      const r = lowBatteryAlert(level, charging, st);
      st = r.next;
      return r.alert;
    };
    expect(step(25)).toBeNull();
    expect(step(19)).toBe('warn');
    expect(step(15)).toBeNull();
    expect(step(9)).toBe('critical');
    expect(step(8)).toBeNull();
    expect(step(40, true)).toBeNull();
    expect(step(18)).toBe('warn');
  });
});
