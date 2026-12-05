/**
 * Band alarms (V2 frame kind 0x2C). Layout from the community protocol notes (docs/PLAN.md §2.3), verified on
 * the Y25 (FW 1.00.29, 2026-12-05): write echoes [0x02], read returns the list, weekday bit0 = Monday,
 * the band vibrates at the minute (event 0x73 0x34) and its button silences it locally:
 *   request  : op (0x01 read | 0x02 write), count, records…
 *   record   : len (= 4 + name bytes), flags (bit7 enabled · bits0-6 weekdays, bit0 = Monday), minute of day u16 LE, name
 * The band rings by itself (vibration) and the user silences it with the side button.
 */
import { makeBigPacket } from './framing';
import { BigKind } from './commands';

export interface BandAlarm {
  enabled: boolean;
  hour: number;
  minute: number;
  /** Weekdays it repeats on, 0 = Monday … 6 = Sunday. Empty = once. */
  days: number[];
  label?: string;
}

/** Most Yawell bands keep 10 alarm slots. */
export const MAX_BAND_ALARMS = 10;
const MAX_NAME = 28;

export const AlarmOp = { read: 0x01, write: 0x02 } as const;

export function daysMask(days: number[]): number {
  return days.reduce((m, d) => (d >= 0 && d <= 6 ? m | (1 << d) : m), 0);
}

export function daysFromMask(mask: number): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d));
}

function nameBytes(label = ''): number[] {
  // ASCII only: the band's font has no accents; strip them instead of sending garbage.
  const ascii = label.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  return Array.from(ascii.slice(0, MAX_NAME), (c) => c.charCodeAt(0));
}

export function encodeAlarmRecord(a: BandAlarm): number[] {
  const minutes = (Math.max(0, Math.min(23, a.hour)) * 60 + Math.max(0, Math.min(59, a.minute))) & 0xffff;
  const name = nameBytes(a.label);
  const flags = (a.enabled ? 0x80 : 0) | daysMask(a.days);
  return [4 + name.length, flags, minutes & 0xff, minutes >> 8, ...name];
}

export const alarmEnc = {
  read: () => makeBigPacket(BigKind.Alarms, [AlarmOp.read]),
  write(alarms: BandAlarm[]) {
    const list = alarms.slice(0, MAX_BAND_ALARMS);
    return makeBigPacket(BigKind.Alarms, [AlarmOp.write, list.length, ...list.flatMap(encodeAlarmRecord)]);
  },
};

/** Parses a read (or write echo) payload: op, count, records. Stops at the first malformed record. */
export function decodeAlarms(payload: ArrayLike<number>): { op: number; alarms: BandAlarm[] } {
  const p = Array.from(payload);
  const op = p[0] ?? 0;
  const count = p[1] ?? 0;
  const alarms: BandAlarm[] = [];
  let i = 2;
  while (alarms.length < count && i + 4 <= p.length) {
    const len = p[i];
    if (len < 4 || i + len > p.length) break;
    const flags = p[i + 1];
    const minutes = p[i + 2] | (p[i + 3] << 8);
    const label = String.fromCharCode(...p.slice(i + 4, i + len));
    alarms.push({
      enabled: (flags & 0x80) !== 0,
      days: daysFromMask(flags & 0x7f),
      hour: Math.floor(minutes / 60) % 24,
      minute: minutes % 60,
      ...(label ? { label } : {}),
    });
    i += len;
  }
  return { op, alarms };
}
