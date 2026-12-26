/**
 * Wearable abstraction (docs/PLAN.md §3.2). The Y25 adapter is the first implementation;
 * other Yawell/Colmi devices or brands plug in here.
 */
import type { BleTransport, ScanResult, Unsubscribe } from '@/ble/types';
import type { LocalDate } from '@/lib/dates';
import type {
  ActivityRecord,
  BandAlarm,
  Battery,
  Capabilities,
  DeviceEvent,
  HrDay,
  SleepDay,
  Spo2Day,
  TemperatureDay,
} from '@/protocol';

export type DeviceModel = 'yawell-y25';

export interface DeviceInfo {
  model: DeviceModel;
  firmware: string | null;
  hardware: string | null;
  capabilities: Capabilities | null;
}

export interface UserProfile {
  age: number;
  heightCm: number;
  weightKg: number;
  sex: 'male' | 'female' | 'other';
}

export type HrStatus = 'ok' | 'worn_incorrectly' | 'no_data' | 'unknown';

export interface HrSample {
  /** 0 while the sensor warms up or when status is not 'ok'. */
  bpm: number;
  status: HrStatus;
}

export interface LiveHeartRate {
  /** Stops the measurement on the band. */
  stop(): Promise<void>;
}

export interface SpotMeasurement {
  /** Resolves with bpm, or rejects with MeasureError / TimeoutError / 'cancelled'. */
  result: Promise<number>;
  cancel(): Promise<void>;
}

export class MeasureError extends Error {
  constructor(readonly reason: 'worn_incorrectly' | 'no_data' | 'cancelled') {
    super(`measure: ${reason}`);
    this.name = 'MeasureError';
  }
}

export interface DeviceSession {
  readonly id: string;
  readonly info: DeviceInfo;
  battery(): Promise<Battery>;
  /** Sets the band clock to local wall-clock time; returns the capability bitmap it answers with. */
  setTime(now?: Date): Promise<Capabilities>;
  setUserProfile(p: UserProfile): Promise<void>;
  findDevice(): Promise<void>;
  /** Alarms stored on the band (it vibrates on its own; the side button silences it). */
  alarms(): Promise<BandAlarm[]>;
  /** Replaces the band's whole alarm list. */
  setAlarms(list: BandAlarm[]): Promise<void>;
  /** Continuous 1 Hz HR (0x69 type 6). 0 bpm while the sensor warms up (~11 s). Holds the channel until stop(). */
  liveHeartRate(onSample: (s: HrSample) => void): LiveHeartRate;
  /** One-off HR measurement (0x69 type 1): ~26 s of warm-up, then the first reading. */
  measureHeartRate(opts?: { timeoutMs?: number }): SpotMeasurement;
  onEvent(cb: (e: DeviceEvent) => void): Unsubscribe;
  disconnect(): Promise<void>;

  // ---- history (the band keeps ~7 days; values are on local wall-clock time)
  /** 5-min HR slots of a local day (0 = no reading). Slots after "now" are zeroed. */
  heartRateDay(date: LocalDate, now?: Date): Promise<HrDay | null>;
  /** Hourly activity records for `daysAgo` (0 = today). */
  activityDay(daysAgo: number): Promise<ActivityRecord[]>;
  /** 48 half-hour HRV values (ms, 0 = none) for `daysAgo`. */
  hrvDay(daysAgo: number): Promise<number[] | null>;
  /** 48 half-hour stress values (0 = none) for today. */
  stressToday(): Promise<number[] | null>;
  sleepHistory(): Promise<SleepDay[]>;
  spo2History(): Promise<Spo2Day[]>;
  /** Night/day temperature, one day per request, newest first (up to maxDaysBack). */
  temperatureHistory(maxDaysBack?: number): Promise<TemperatureDay[]>;
}

export interface ConnectOptions {
  autoConnect?: boolean;
  /** Pause after subscribing before the first command (the band needs ~2 s to settle). */
  settleMs?: number;
}

export interface DeviceAdapter {
  readonly model: DeviceModel;
  readonly displayName: string;
  readonly namePrefixes: string[];
  matches(r: Pick<ScanResult, 'name'>): boolean;
  connect(transport: BleTransport, id: string, opts?: ConnectOptions): Promise<DeviceSession>;
}
