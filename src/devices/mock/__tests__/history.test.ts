import { describe, expect, it } from 'vitest';

import { localDateOf } from '@/lib/dates';
import {
  ActivityCollector,
  BigDataAssembler,
  decBigSleep,
  decBigSpo2,
  decBigTemperature,
  HalfHourSeriesCollector,
  HrHistoryCollector,
  isValidPacket,
  Op,
} from '@/protocol';

import {
  activityPackets,
  halfHourPackets,
  hrHistoryPackets,
  simulateDay,
  sleepFrame,
  spo2Frame,
  temperatureFrame,
} from '../history';

const now = new Date(2026, 10, 27, 14, 30);
const past = simulateDay('2026-11-25', now);

const feed = <T>(c: { feed(p: Uint8Array): boolean; done: boolean; result(): T }, packets: Uint8Array[]) => {
  for (const p of packets) {
    expect(isValidPacket(p)).toBe(true);
    c.feed(p);
  }
  expect(c.done).toBe(true);
  return c.result();
};
const frame = (f: Uint8Array) => {
  const [out] = new BigDataAssembler().feed(f);
  expect(out.crcOk).toBe(true);
  return out.payload;
};

describe('synthetic history ⇄ Y25 bytes', () => {
  it('is deterministic per date', () => {
    expect(simulateDay('2026-11-25', now)).toEqual(past);
    expect(simulateDay('2026-11-24', now).hr).not.toEqual(past.hr);
  });

  it('looks physiological', () => {
    const night = past.hr.slice(12, 60).filter(Boolean); // 01:00–05:00
    expect(Math.max(...night)).toBeLessThan(65);
    expect(past.sleep!.stages.reduce((s, x) => s + x.minutes, 0)).toBe(past.sleep!.endMin - past.sleep!.startMin);
    expect(past.activity.reduce((s, a) => s + a.steps, 0)).toBeGreaterThan(3000);
  });

  it('leaves the future of today empty', () => {
    const today = simulateDay(localDateOf(now), now);
    expect(today.hr.slice(Math.floor((14 * 60 + 30) / 5) + 1).every((v) => v === 0)).toBe(true);
    expect(Math.max(...today.activity.map((a) => a.hour))).toBeLessThanOrEqual(14);
  });

  it('HR day round-trips through 0x15 packets', () => {
    const packets = hrHistoryPackets(past.date, past.hr);
    expect(packets).toHaveLength(24);
    expect(feed(new HrHistoryCollector(), packets).bpm).toEqual(past.hr);
  });

  it('activity round-trips through 0x43 packets (kcal / 100)', () => {
    const r = feed(new ActivityCollector(), activityPackets(past.date, past.activity));
    expect(r.newCalorieProtocol).toBe(true);
    expect(r.records.map((x) => [x.quarter / 4, x.steps, x.kcal, x.distanceM])).toEqual(
      past.activity.map((a) => [a.hour, a.steps, a.kcal, a.distanceM]),
    );
    expect(r.records.every((x) => x.date === past.date)).toBe(true);
  });

  it('HRV and stress round-trip through half-hour packets', () => {
    expect(feed(new HalfHourSeriesCollector(Op.HrvHistory), halfHourPackets(Op.HrvHistory, past.hrv))).toEqual(past.hrv);
    expect(feed(new HalfHourSeriesCollector(Op.StressHistory), halfHourPackets(Op.StressHistory, past.stress))).toEqual(
      past.stress,
    );
  });

  it('sleep, SpO2 and temperature round-trip through V2 frames', () => {
    const [s] = decBigSleep(frame(sleepFrame([{ daysAgo: 2, sleep: past.sleep! }])));
    expect(s.startMin).toBe(past.sleep!.startMin);
    expect(s.endMin).toBe(past.sleep!.endMin);
    expect(s.stages.map((x) => [x.stage, x.minutes])).toEqual(past.sleep!.stages.map((x) => [x.stage, x.minutes]));

    const spo2 = decBigSpo2(
      frame(
        spo2Frame([
          { daysAgo: 2, spo2: past.spo2 },
          { daysAgo: 0, spo2: past.spo2 },
        ]),
      ),
    );
    expect(spo2.map((d) => d.daysAgo)).toEqual([2, 0]);
    expect(spo2[0].hourly.map((h) => ({ min: h.min, max: h.max }))).toEqual(past.spo2);

    const [t] = decBigTemperature(frame(temperatureFrame([{ daysAgo: 2, temp: past.temp }])));
    expect(t.celsius).toEqual(past.temp);
  });
});
