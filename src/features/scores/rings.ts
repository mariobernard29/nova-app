/** The three configurable rings on Inicio: what each metric shows, its scale and color. */
import type { Href } from 'expo-router';
import { create } from 'zustand';

import type { DailyMetricsRow } from '@/db/metricsRepo';
import { kv } from '@/lib/kv';
import { color } from '@/theme/tokens';

import { fmtDuration, ZONE_COLOR } from './labels';

export type RingKey = 'readiness' | 'recovery' | 'sleep' | 'strain' | 'sleep_time' | 'hrv' | 'rhr' | 'spo2' | 'steps';

export interface RingInput {
  night: DailyMetricsRow | null; // night-based scores (last night)
  today: DailyMetricsRow | null; // today's day-based values (strain, steps)
  stepsGoal: number;
}

export interface RingMetric {
  key: RingKey;
  label: string;
  /** Value and its full-scale maximum (the ring fills value / max). */
  read(i: RingInput): { value: number | null; max: number };
  format(v: number): string;
  tint(i: RingInput): string;
  route: Href;
}

export const RING_METRICS: Record<RingKey, RingMetric> = {
  readiness: {
    key: 'readiness',
    label: 'Readiness',
    read: (i) => ({ value: i.night?.status === 'ok' ? i.night.readiness : null, max: 100 }),
    format: (v) => String(Math.round(v)),
    tint: () => color.icon,
    route: '/recovery',
  },
  recovery: {
    key: 'recovery',
    label: 'Recovery',
    read: (i) => ({ value: i.night?.recovery ?? null, max: 100 }),
    format: (v) => `${Math.round(v)}%`,
    tint: (i) => (i.night?.recovery_zone ? ZONE_COLOR[i.night.recovery_zone] : color.icon),
    route: '/recovery',
  },
  sleep: {
    key: 'sleep',
    label: 'Sueño',
    read: (i) => ({ value: i.night?.sleep_score ?? null, max: 100 }),
    format: (v) => String(Math.round(v)),
    tint: () => color.accent.sleep,
    route: '/sleep',
  },
  sleep_time: {
    key: 'sleep_time',
    label: 'Horas de sueño',
    read: (i) => ({ value: i.night?.sleep_min ?? null, max: i.night?.sleep_need_min ?? 480 }),
    format: (v) => fmtDuration(v).replace(' min', '').replace(' h ', ':'),
    tint: () => color.accent.sleep,
    route: '/sleep',
  },
  strain: {
    key: 'strain',
    label: 'Strain',
    read: (i) => ({ value: i.today?.strain ?? null, max: 21 }),
    format: (v) => v.toFixed(1),
    tint: () => color.accent.strain,
    route: '/strain',
  },
  hrv: {
    key: 'hrv',
    label: 'HRV',
    read: (i) => ({ value: i.night?.hrv ?? null, max: 120 }),
    format: (v) => String(Math.round(v)),
    tint: () => color.icon,
    route: '/health',
  },
  rhr: {
    key: 'rhr',
    label: 'FC reposo',
    read: (i) => ({ value: i.night?.rhr ?? null, max: 100 }),
    format: (v) => String(Math.round(v)),
    tint: () => color.accent.heart,
    route: '/health',
  },
  spo2: {
    key: 'spo2',
    label: 'SpO₂',
    read: (i) => ({ value: i.night?.spo2 ?? null, max: 100 }),
    format: (v) => `${Math.round(v)}%`,
    tint: () => color.state.info,
    route: '/health',
  },
  steps: {
    key: 'steps',
    label: 'Pasos',
    read: (i) => ({ value: i.today?.steps ?? null, max: i.stepsGoal }),
    format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v))),
    tint: () => color.accent.steps,
    route: '/activity',
  },
};

export const RING_ORDER: RingKey[] = ['readiness', 'recovery', 'sleep', 'sleep_time', 'strain', 'hrv', 'rhr', 'spo2', 'steps'];
const DEFAULT: [RingKey, RingKey, RingKey] = ['recovery', 'sleep', 'strain'];
const KEY = 'today.rings.v1';

interface RingsState {
  rings: [RingKey, RingKey, RingKey];
  load(): Promise<void>;
  setRing(slot: 0 | 1 | 2, key: RingKey): Promise<void>;
}

export const useRings = create<RingsState>((set, get) => ({
  rings: DEFAULT,
  async load() {
    const raw = await kv.get(KEY);
    const parsed = raw ? (JSON.parse(raw) as RingKey[]) : null;
    if (parsed?.length === 3 && parsed.every((k) => k in RING_METRICS)) set({ rings: parsed as [RingKey, RingKey, RingKey] });
  },
  async setRing(slot, key) {
    const rings = [...get().rings] as [RingKey, RingKey, RingKey];
    rings[slot] = key;
    set({ rings });
    await kv.set(KEY, JSON.stringify(rings));
  },
}));
