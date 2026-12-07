/**
 * Today's running totals pushed by the band (0x73 0x12 "live activity": steps / kcal / distance accumulated
 * since local midnight). The 0x43 history is hourly and only refreshes on sync, so it lags the band's screen
 * by up to an hour; while connected, the live count is fresher.
 * Only steps are shown from here: the kcal scale of 0x12 (/10) is not yet verified against the band's screen
 * (0x43 uses /100), so kcal/distance are kept for the Data screen comparison only.
 */
import { create } from 'zustand';

import { localDateOf, type LocalDate } from '@/lib/dates';

export interface LiveActivity {
  date: LocalDate;
  steps: number;
  kcal: number;
  distanceM: number;
  at: number;
}

interface LiveActivityState {
  live: LiveActivity | null;
  record(a: { steps: number; kcal: number; distanceM: number }, now?: Date): void;
}

export const useLiveActivity = create<LiveActivityState>((set) => ({
  live: null,
  record(a, now = new Date()) {
    set({ live: { ...a, date: localDateOf(now), at: now.getTime() } });
  },
}));

/** Steps to show for today: the larger of the synced history and the band's live count (same local day). */
export function todaySteps(historySteps: number | null | undefined, live: LiveActivity | null, now = new Date()): number {
  const h = historySteps ?? 0;
  return live && live.date === localDateOf(now) ? Math.max(h, live.steps) : h;
}

export const useTodaySteps = (historySteps: number | null | undefined) =>
  todaySteps(
    historySteps,
    useLiveActivity((s) => s.live),
  );
