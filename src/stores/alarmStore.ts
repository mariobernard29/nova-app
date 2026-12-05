/**
 * Band alarms + sleep planner. The list lives on the phone (kv) and is written to the band whenever it
 * connects or changes; the band then rings on its own (vibration, silenced with its button).
 * The planner also schedules the phone side: the smart-wake task, the latest-time ring and reminders.
 */
import { Platform } from 'react-native';
import { create } from 'zustand';

import { NovaBackground } from '../../modules/nova-background';
import {
  bandAlarmsFor,
  bedtimeReminders,
  DEFAULT_PLAN,
  fmtClock,
  nextWake,
  suggestedBedtime,
  weekdayOf,
  type SleepPlan,
  type UserAlarm,
} from '@/features/alarms/plan';
import { localDateOf } from '@/lib/dates';
import { kv } from '@/lib/kv';
import { requestNotifications, scheduleBedtimeReminders, scheduleWakeNotification } from '@/lib/notifications';
import { MAX_BAND_ALARMS } from '@/protocol';

import { useDevice } from './deviceStore';
import { useProfile } from './profileStore';

const KEY = 'alarms.v1';
const TEST_LABEL = 'PRUEBA';

type BandSync = 'idle' | 'pending' | 'syncing' | 'ok' | 'error';

interface Persisted {
  alarms: UserAlarm[];
  plan: SleepPlan;
  skipPlanOn: string | null;
}

interface AlarmState extends Persisted {
  loaded: boolean;
  band: BandSync;
  bandError: string | null;
  lastBandSync: number | null;
  /** Android 12+: exact alarms need a special-access permission for the phone alarm. */
  exactAllowed: boolean;
  testing: boolean;

  load(): Promise<void>;
  saveAlarm(a: UserAlarm): Promise<void>;
  removeAlarm(id: string): Promise<void>;
  toggleAlarm(id: string, enabled: boolean): Promise<void>;
  setPlan(patch: Partial<SleepPlan>): Promise<void>;
  /** After a smart wake-up: no more planner alarm on the band today. */
  skipPlanToday(): Promise<void>;
  syncBand(): Promise<void>;
  applySchedules(): Promise<void>;
  /** Writes a test alarm one minute from now, then restores the list. */
  testBand(): Promise<boolean>;
  refreshExact(): void;
}

let loadPromise: Promise<void> | null = null;

export const newAlarmId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** The sleep need used for the suggested bedtime and reminders: the profile's goal. */
export function planNeedMin(): number {
  return useProfile.getState().profile?.sleepGoalMin ?? 480;
}

export const useAlarms = create<AlarmState>((set, get) => {
  const persist = async () => {
    const { alarms, plan, skipPlanOn } = get();
    await kv.set(KEY, JSON.stringify({ alarms, plan, skipPlanOn } satisfies Persisted));
  };

  const changed = async () => {
    await persist();
    await Promise.all([get().syncBand(), get().applySchedules()]);
  };

  const bandList = (extra: ReturnType<typeof bandAlarmsFor> = []) => {
    const { alarms, plan, skipPlanOn } = get();
    const now = new Date();
    const list = bandAlarmsFor(alarms, plan, { today: weekdayOf(now), skipPlanToday: skipPlanOn === localDateOf(now) });
    return [...list, ...extra].slice(-MAX_BAND_ALARMS);
  };

  return {
    alarms: [],
    plan: DEFAULT_PLAN,
    skipPlanOn: null,
    loaded: false,
    band: 'idle',
    bandError: null,
    lastBandSync: null,
    exactAllowed: true,
    testing: false,

    load() {
      loadPromise ??= (async () => {
        const raw = await kv.get(KEY);
        if (raw) {
          const p = JSON.parse(raw) as Partial<Persisted>;
          set({ alarms: p.alarms ?? [], plan: { ...DEFAULT_PLAN, ...p.plan }, skipPlanOn: p.skipPlanOn ?? null });
        }
        set({ loaded: true, exactAllowed: NovaBackground.canScheduleExactAlarms() });
        // Write the list every time the band (re)connects.
        useDevice.subscribe((s, prev) => {
          if (s.status === 'connected' && prev.status !== 'connected') void get().syncBand();
        });
        if (useDevice.getState().status === 'connected') void get().syncBand();
        void get().applySchedules();
      })();
      return loadPromise;
    },

    async saveAlarm(a) {
      const exists = get().alarms.some((x) => x.id === a.id);
      set({ alarms: exists ? get().alarms.map((x) => (x.id === a.id ? a : x)) : [...get().alarms, a] });
      await changed();
    },

    async removeAlarm(id) {
      set({ alarms: get().alarms.filter((x) => x.id !== id) });
      await changed();
    },

    async toggleAlarm(id, enabled) {
      set({ alarms: get().alarms.map((x) => (x.id === id ? { ...x, enabled } : x)) });
      await changed();
    },

    async setPlan(patch) {
      const plan = { ...get().plan, ...patch };
      set({ plan });
      if (plan.enabled && (plan.phoneSound || plan.bedtimeReminder) && Platform.OS !== 'web') await requestNotifications();
      await changed();
    },

    async skipPlanToday() {
      set({ skipPlanOn: localDateOf(new Date()) });
      await persist();
      await get().syncBand();
    },

    async syncBand() {
      const session = useDevice.getState().session();
      if (!session) {
        set({ band: 'pending' });
        return;
      }
      set({ band: 'syncing', bandError: null });
      try {
        await session.setAlarms(bandList());
        set({ band: 'ok', lastBandSync: Date.now() });
      } catch (e) {
        set({ band: 'error', bandError: e instanceof Error ? e.message : String(e) });
      }
    },

    async applySchedules() {
      const { plan } = get();
      const next = nextWake(plan, new Date());
      // Android: the smart task at the window start + the latest-time ring (native exact alarms).
      if (Platform.OS === 'android') {
        if (next && (plan.phoneSound || plan.windowMin > 0)) {
          const ok = NovaBackground.scheduleWake(next.windowStart, next.wake, plan.windowMin > 0, plan.phoneSound);
          set({ exactAllowed: ok || NovaBackground.canScheduleExactAlarms() });
        } else NovaBackground.cancelWake();
      }
      // iOS: a notification with sound at the latest wake time.
      await scheduleWakeNotification(next && plan.phoneSound ? next.wake : null).catch(() => undefined);
      const need = planNeedMin();
      await scheduleBedtimeReminders(
        bedtimeReminders(plan, need),
        `Para dormir ${Math.round(need / 60)} h y despertar a las ${fmtClock(plan.wake)}, acuéstate a las ${fmtClock(suggestedBedtime(plan.wake, need))}.`,
      ).catch(() => undefined);
    },

    async testBand() {
      const session = useDevice.getState().session();
      if (!session) return false;
      set({ testing: true });
      const at = new Date(Date.now() + 60_000);
      try {
        await session.setAlarms(
          bandList([{ enabled: true, hour: at.getHours(), minute: at.getMinutes(), days: [weekdayOf(at)], label: TEST_LABEL }]),
        );
        // Restore the real list once the test alarm has rung.
        setTimeout(() => void get().syncBand().finally(() => set({ testing: false })), 150_000);
        return true;
      } catch (e) {
        set({ testing: false, band: 'error', bandError: e instanceof Error ? e.message : String(e) });
        return false;
      }
    },

    refreshExact() {
      set({ exactAllowed: NovaBackground.canScheduleExactAlarms() });
    },
  };
});
