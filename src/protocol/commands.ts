/**
 * Opcodes and request encoders. Byte layouts: docs/PLAN.md §2.3 (verified on the Y25 in M0, §2.4.1).
 */
import { le32, makeBigPacket, makePacket, toBcd } from './framing';

export const UUID = {
  uartService: '6e40fff0-b5a3-f393-e0a9-e50e24dcca9e',
  uartWrite: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  uartNotify: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  bigService: 'de5bf728-d711-4e47-af26-65e3012a5dc7',
  bigWrite: 'de5bf72a-d711-4e47-af26-65e3012a5dc7',
  bigNotify: 'de5bf729-d711-4e47-af26-65e3012a5dc7',
  deviceInfoService: '180a',
  firmwareRevision: '2a26',
  hardwareRevision: '2a27',
} as const;

export const Op = {
  SetTime: 0x01,
  Button: 0x02,
  Battery: 0x03,
  PhoneName: 0x04,
  UserPrefs: 0x0a,
  HrHistory: 0x15,
  HrLogSetting: 0x16,
  RealtimeHrLegacy: 0x1e, // Y25: unsupported (answers 0x9E EE)
  Goals: 0x21,
  Spo2Setting: 0x2c,
  PacketSize: 0x2f,
  StressSetting: 0x36,
  StressHistory: 0x37,
  HrvSetting: 0x38,
  HrvHistory: 0x39,
  TempSetting: 0x3a,
  ActivityHistory: 0x43,
  FindDevice: 0x50,
  MeasureStart: 0x69,
  MeasureStop: 0x6a,
  DeviceEvent: 0x73,
} as const;

export const BigKind = { Temperature: 0x25, Sleep: 0x27, Spo2: 0x2a, Alarms: 0x2c } as const;

export const MeasureType = {
  hr: 1,
  bp: 2,
  spo2: 3,
  fatigue: 4,
  realtimeHr: 6, // Y25: continuous 1 Hz stream after ~11 s warm-up, until 0x6A 06
  pressure: 8,
  hrv: 10,
} as const;
export type MeasureKind = keyof typeof MeasureType;

export const MeasureAction = { start: 1, pause: 2, continue: 3, stop: 4 } as const;

/** Local wall-clock fields; the Y25 runs on local time (M0). */
export interface WallClock {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function wallClockOf(d: Date): WallClock {
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
    second: d.getSeconds(),
  };
}

/** Midnight of a local calendar day encoded as if it were UTC (the format 0x15 expects). */
export function wallMidnightEpoch(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / 1000;
}

export const Language = { chinese: 0, english: 1 } as const;

export const enc = {
  setTime(t: WallClock, language: number = Language.english) {
    return makePacket(Op.SetTime, [
      toBcd(t.year % 2000),
      toBcd(t.month),
      toBcd(t.day),
      toBcd(t.hour),
      toBcd(t.minute),
      toBcd(t.second),
      language,
    ]);
  },
  battery: () => makePacket(Op.Battery),
  phoneName: (name = 'NV', major = 2, minor = 10) =>
    makePacket(Op.PhoneName, [major, minor, ...Array.from(name.slice(0, 12), (c) => c.charCodeAt(0) & 0x7f)]),
  userPrefs(p: {
    age: number;
    heightCm: number;
    weightKg: number;
    sex: 'male' | 'female' | 'other';
    h12?: boolean;
    imperial?: boolean;
  }) {
    const sex = { male: 0, female: 1, other: 2 }[p.sex];
    const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    return makePacket(Op.UserPrefs, [
      0x02,
      p.h12 ? 1 : 0,
      p.imperial ? 1 : 0,
      sex,
      clamp(p.age),
      clamp(p.heightCm),
      clamp(p.weightKg),
      0,
      0,
      0,
    ]);
  },
  hrHistory: (dayEpoch: number) => makePacket(Op.HrHistory, le32(dayEpoch)),
  hrLogRead: () => makePacket(Op.HrLogSetting, [0x01]),
  hrLogWrite(enabled: boolean, minutes: number) {
    const m = Math.max(5, Math.min(60, Math.round(minutes / 5) * 5));
    return makePacket(Op.HrLogSetting, [0x02, enabled ? 1 : 2, m]);
  },
  goalsRead: () => makePacket(Op.Goals, [0x01]),
  toggleRead: (op: number) => makePacket(op, [0x01]),
  toggleWrite: (op: number, enabled: boolean) => makePacket(op, [0x02, enabled ? 1 : 0]),
  tempSettingRead: () => makePacket(Op.TempSetting, [0x03, 0x01]),
  tempSettingWrite: (enabled: boolean) => makePacket(Op.TempSetting, [0x03, 0x02, enabled ? 1 : 0]),
  stressHistory: () => makePacket(Op.StressHistory),
  hrvHistory: (daysAgo: number) => makePacket(Op.HrvHistory, le32(daysAgo)),
  activityHistory: (dayOffset: number) => makePacket(Op.ActivityHistory, [dayOffset, 0x0f, 0x00, 0x5f, 0x01]),
  findDevice: () => makePacket(Op.FindDevice, [0x55, 0xaa]),
  measureStart: (kind: MeasureKind, action: number = MeasureAction.start) =>
    makePacket(Op.MeasureStart, [MeasureType[kind], action]),
  measureStop: (kind: MeasureKind) => makePacket(Op.MeasureStop, [MeasureType[kind], 0, 0]),
  bigSleep: () => makeBigPacket(BigKind.Sleep, [0xff]),
  bigSpo2: () => makeBigPacket(BigKind.Spo2, [0xff]),
  /** Day selector: 0 = today, 1 = yesterday, … (verified on the Y25, 1-dic-2026). */
  bigTemperature: (daysAgo = 0) => makeBigPacket(BigKind.Temperature, [daysAgo]),
};
