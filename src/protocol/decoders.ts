/**
 * Response decoders and multi-packet collectors. Offsets are over the whole 16-byte packet.
 */
import { Op } from './commands';
import { fromBcd, u16le, u24be, u24le, u32le } from './framing';

type Bytes = ArrayLike<number>;

// ---------------------------------------------------------------- single packets

export interface Battery {
  level: number;
  charging: boolean;
}
export const decBattery = (p: Bytes): Battery => ({ level: p[1], charging: p[2] === 1 });

/** Response to 0x01 (bit layout from colmi_r02_client). Not fully reliable: Y25 reports manualHr=false yet supports it. */
export interface Capabilities {
  temperature: boolean;
  spo2: boolean;
  bloodPressure: boolean;
  newSleepProtocol: boolean;
  manualHr: boolean;
  stress: boolean;
  hrv: boolean;
  weather: boolean;
  contacts: boolean;
  maxWatchFaces: number;
}
export function decCapabilities(p: Bytes): Capabilities {
  const b = (i: number) => p[i + 1];
  return {
    temperature: b(0) === 1,
    spo2: (b(3) & 2) !== 0,
    bloodPressure: (b(3) & 4) !== 0,
    weather: (b(3) & 32) !== 0,
    newSleepProtocol: b(8) === 1,
    maxWatchFaces: b(9),
    contacts: (b(10) & 1) !== 0,
    manualHr: (b(11) & 1) !== 0,
    stress: (b(13) & 16) !== 0,
    hrv: (b(13) & 32) !== 0,
  };
}

export const decHrLogSetting = (p: Bytes) => ({ enabled: p[2] === 1, minutes: p[3] });
export const decToggle = (p: Bytes) => ({ enabled: p[2] === 1 });
export const decTempSetting = (p: Bytes) => ({ enabled: p[3] === 1 });

/** 0x21. Calories are in cal (Y25 default 300000 = 300 kcal). */
export const decGoals = (p: Bytes) => ({
  steps: u24le(p, 2),
  kcal: u24le(p, 5) / 1000,
  distanceM: u24le(p, 8),
  sportMin: u16le(p, 11),
  sleepMin: u16le(p, 13),
});

export type MeasureError = 'ok' | 'worn_incorrectly' | 'no_data' | 'unknown';
export interface MeasureReading {
  type: number;
  error: MeasureError;
  value: number;
}
export const decMeasure = (p: Bytes): MeasureReading => ({
  type: p[1],
  error: (['ok', 'worn_incorrectly', 'no_data'] as const)[p[2]] ?? 'unknown',
  value: p[3],
});

export type DeviceEvent =
  | { event: 'new_hr' | 'new_spo2' | 'new_steps' }
  | { event: 'battery'; level: number; charging: boolean }
  | { event: 'live_activity'; steps: number; kcal: number; distanceM: number }
  /** Side button pressed (opcode 0x02, sent by bands with a button). */
  | { event: 'button'; code: number }
  /** A band alarm started ringing (0x73 0x34, seen on the Y25 at the alarm minute). The Y25 silences it with
   *  its button locally and sends nothing for the press. */
  | { event: 'alarm_ring' }
  | { event: 'unknown'; sub: number };

export function decDeviceEvent(p: Bytes): DeviceEvent {
  switch (p[1]) {
    case 0x01:
      return { event: 'new_hr' };
    case 0x03:
      return { event: 'new_spo2' };
    case 0x04:
      return { event: 'new_steps' };
    case 0x0c:
      return { event: 'battery', level: p[2], charging: p[3] === 1 };
    case 0x34:
      return { event: 'alarm_ring' };
    case 0x12:
      return { event: 'live_activity', steps: u24be(p, 2), kcal: u24be(p, 5) / 10, distanceM: u24be(p, 8) };
    default:
      return { event: 'unknown', sub: p[1] };
  }
}

// ---------------------------------------------------------------- collectors

export abstract class Collector<T> {
  abstract readonly op: number;
  packets: Uint8Array[] = [];
  done = false;
  empty = false;

  /** Returns true if the packet belonged to this collector. */
  feed(p: Uint8Array): boolean {
    if (p[0] !== this.op) return false;
    this.packets.push(p);
    this.onPacket(p);
    return true;
  }
  protected abstract onPacket(p: Uint8Array): void;
  abstract result(): T;
}

export interface HrDay {
  /** Wall-clock epoch of the day's local midnight, as echoed by the band. */
  wallMidnight: number | null;
  intervalMin: number;
  /** bpm per slot from midnight; 0 = no reading. */
  bpm: number[];
}

/** 0x15: header (idx 0), then idx 1 with timestamp + 9 values, then 13 values per packet. */
export class HrHistoryCollector extends Collector<HrDay> {
  readonly op = Op.HrHistory;
  private total: number | null = null;
  private interval = 5;
  private ts: number | null = null;
  private slots: number[] = [];

  constructor(private readonly nowWall?: number) {
    super();
  }

  protected onPacket(p: Uint8Array) {
    const idx = p[1];
    if (idx === 0xff) {
      this.empty = this.done = true;
      return;
    }
    if (idx === 0) {
      this.total = p[2];
      this.interval = p[3] || 5;
    } else if (idx === 1) {
      this.ts = u32le(p, 2);
      this.slots.push(...p.slice(6, 15));
    } else {
      this.slots.push(...p.slice(2, 15));
    }
    if (this.total !== null && idx === this.total - 1) this.done = true;
  }

  result(): HrDay {
    const bpm = this.slots.slice(0, 1440 / this.interval);
    if (this.nowWall !== undefined && this.ts !== null) {
      // Slots after "now" can hold stale data from an older day.
      for (let i = 0; i < bpm.length; i++) if (this.ts + i * this.interval * 60 > this.nowWall) bpm[i] = 0;
    }
    return { wallMidnight: this.ts, intervalMin: this.interval, bpm };
  }
}

/** 0x37 stress (today only) / 0x39 HRV (days ago): 48 half-hour slots. */
export class HalfHourSeriesCollector extends Collector<number[]> {
  private slots: number[] = [];
  constructor(readonly op: number) {
    super();
  }
  protected onPacket(p: Uint8Array) {
    const idx = p[1];
    if (idx === 0xff) {
      this.empty = this.done = true;
      return;
    }
    if (idx === 1) this.slots.push(...p.slice(3, 15));
    else if (idx >= 2) this.slots.push(...p.slice(2, 15));
    if (this.slots.length >= 48 || idx === 4) this.done = true;
  }
  result() {
    return this.slots.slice(0, 48);
  }
}

export interface ActivityRecord {
  date: string; // YYYY-MM-DD (local)
  quarter: number; // 0-95; Y25 only reports whole hours (multiples of 4)
  steps: number;
  kcal: number;
  distanceM: number;
}

/** 0x43: one record per (quarter-)hour. Y25 sets the new-calorie flag: kcal = raw / 100. */
export class ActivityCollector extends Collector<{ newCalorieProtocol: boolean; records: ActivityRecord[] }> {
  readonly op = Op.ActivityHistory;
  private newCal = false;
  private records: ActivityRecord[] = [];

  protected onPacket(p: Uint8Array) {
    if (p[1] === 0xff) {
      this.empty = this.done = true;
      return;
    }
    if (p[1] === 0xf0) {
      this.newCal = p[3] === 1;
      return;
    }
    const raw = u16le(p, 7);
    const pad = (n: number) => String(n).padStart(2, '0');
    this.records.push({
      date: `20${pad(fromBcd(p[1]))}-${pad(fromBcd(p[2]))}-${pad(fromBcd(p[3]))}`,
      quarter: p[4],
      kcal: this.newCal ? raw / 100 : raw / 1000,
      steps: u16le(p, 9),
      distanceM: u16le(p, 11),
    });
    if (p[5] === p[6] - 1) this.done = true;
  }
  result() {
    return { newCalorieProtocol: this.newCal, records: this.records };
  }
}

// ---------------------------------------------------------------- big data (V2)

export const SLEEP_STAGES: Record<number, SleepStage> = { 2: 'light', 3: 'deep', 4: 'rem', 5: 'awake' };
export type SleepStage = 'light' | 'deep' | 'rem' | 'awake' | 'unknown';

export interface SleepDay {
  daysAgo: number;
  /** Minutes after local midnight of that day; negative = previous evening. */
  startMin: number;
  endMin: number;
  stages: { startMin: number; minutes: number; stage: SleepStage }[];
}

export function decBigSleep(payload: Uint8Array): SleepDay[] {
  if (payload.length === 0) return [];
  const out: SleepDay[] = [];
  let i = 1;
  for (let d = 0; d < payload[0] && i + 6 <= payload.length; d++) {
    const daysAgo = payload[i];
    const dayBytes = payload[i + 1];
    let startMin = u16le(payload, i + 2);
    const endMin = u16le(payload, i + 4);
    if (startMin > endMin) startMin -= 1440;
    const stages: SleepDay['stages'] = [];
    let t = startMin;
    for (let j = i + 6, k = 0; k < (dayBytes - 4) >> 1 && j + 1 < payload.length; k++, j += 2) {
      const minutes = payload[j + 1];
      stages.push({ startMin: t, minutes, stage: SLEEP_STAGES[payload[j]] ?? 'unknown' });
      t += minutes;
    }
    out.push({ daysAgo, startMin, endMin, stages });
    i += 2 + dayBytes;
  }
  return out;
}

export interface Spo2Day {
  daysAgo: number;
  hourly: { hour: number; min: number; max: number }[];
}

export function decBigSpo2(payload: Uint8Array): Spo2Day[] {
  const out: Spo2Day[] = [];
  for (let i = 0; i + 49 <= payload.length; i += 49) {
    const daysAgo = payload[i];
    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, min: payload[i + 1 + 2 * h], max: payload[i + 2 + 2 * h] }));
    out.push({ daysAgo, hourly });
    if (daysAgo === 0) break;
  }
  return out;
}

export interface TemperatureDay {
  daysAgo: number;
  /** 48 half-hour values in °C; null = no reading. On the Y25 these look like estimated body temperature. */
  celsius: (number | null)[];
}

export function decBigTemperature(payload: Uint8Array): TemperatureDay[] {
  const out: TemperatureDay[] = [];
  for (let i = 0; i + 50 <= payload.length; i += 50) {
    const celsius = Array.from(payload.slice(i + 2, i + 50), (r) => (r === 0 ? null : Math.round((r / 10 + 20) * 10) / 10));
    out.push({ daysAgo: payload[i], celsius });
  }
  return out;
}
