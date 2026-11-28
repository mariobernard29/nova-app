/**
 * Decoders against real packets captured from the Y25 (FW RS25_1.00.29) during M0.
 * Fixture: src/protocol/fixtures/y25/m0.json (tools/ble-probe/export_fixtures.py).
 */
import { describe, expect, it } from 'vitest';

import fixture from '../fixtures/y25/m0.json';
import {
  ActivityCollector,
  BigDataAssembler,
  BigKind,
  decBattery,
  decBigSleep,
  decBigSpo2,
  decBigTemperature,
  decCapabilities,
  decGoals,
  decHrLogSetting,
  decMeasure,
  decTempSetting,
  decToggle,
  fromHex,
  HalfHourSeriesCollector,
  HrHistoryCollector,
  isErrorResponse,
  isValidPacket,
  Op,
  type Collector,
} from '..';

type Exchange = { request: string; v1: string[]; v2: string[] };
const ex = fixture.exchanges as unknown as Record<string, Exchange>;
/** First response packet of an exchange whose opcode matches the request (events can arrive in between). */
const first = (k: string) => {
  const op = fromHex(ex[k].request)[0];
  return ex[k].v1.map(fromHex).find((p) => p[0] === op)!;
};

function collect<T>(c: Collector<T>, k: string): T {
  for (const h of ex[k].v1) c.feed(fromHex(h));
  expect(c.done).toBe(true);
  return c.result();
}

function bigFrame(k: string, kind: number) {
  const frames = ex[k].v2.flatMap((h) => new BigDataAssembler().feed(fromHex(h)));
  const f = frames.find((x) => x.kind === kind);
  expect(f?.crcOk).toBe(true);
  return f!.payload;
}

describe('Y25 fixtures (M0)', () => {
  it('every V1 packet has a valid checksum', () => {
    for (const e of Object.values(ex)) for (const h of e.v1) expect(isValidPacket(fromHex(h))).toBe(true);
  });

  it('battery', () => {
    expect(decBattery(first('battery'))).toEqual({ level: 100, charging: false });
  });

  it('capabilities from set time', () => {
    const c = decCapabilities(first('set_time'));
    expect(c).toMatchObject({
      temperature: true,
      spo2: true,
      newSleepProtocol: true,
      stress: true,
      hrv: true,
      bloodPressure: false,
    });
  });

  it('monitoring settings and goals', () => {
    expect(decHrLogSetting(first('hr_log_setting'))).toEqual({ enabled: true, minutes: 5 });
    expect(decToggle(first('spo2_setting')).enabled).toBe(true);
    expect(decToggle(first('stress_setting')).enabled).toBe(true);
    expect(decToggle(first('hrv_setting')).enabled).toBe(true);
    expect(decTempSetting(first('temp_setting')).enabled).toBe(true);
    expect(decGoals(first('goals'))).toMatchObject({ steps: 5000, kcal: 300, distanceM: 3000 });
  });

  it('activity history: hourly records, kcal = raw/100', () => {
    const r = collect(new ActivityCollector(), 'activity_day1');
    expect(r.newCalorieProtocol).toBe(true);
    expect(r.records).toHaveLength(18);
    expect(r.records.every((x) => x.quarter % 4 === 0 && x.date === '2026-11-26')).toBe(true);
    expect(r.records.reduce((s, x) => s + x.steps, 0)).toBe(13513);
    expect(r.records.reduce((s, x) => s + x.kcal, 0)).toBeCloseTo(716.1, 0);
  });

  it('activity history: empty day', () => {
    const c = new ActivityCollector();
    collect(c, 'activity_empty');
    expect(c.empty).toBe(true);
  });

  it('HR history: yesterday, 5-min slots, echoed wall-clock midnight', () => {
    const r = collect(new HrHistoryCollector(), 'hr_day1');
    expect(r.wallMidnight).toBe(1795651200);
    expect(r.intervalMin).toBe(5);
    expect(r.bpm).toHaveLength(288);
    const nz = r.bpm.filter(Boolean);
    expect(nz).toHaveLength(242);
    expect(Math.min(...nz)).toBe(54);
    expect(Math.max(...nz)).toBe(119);
  });

  it('HR history: today, zeroing slots after now (01:10 local)', () => {
    const now = 1795737600 + 70 * 60;
    const r = collect(new HrHistoryCollector(now), 'hr_day0');
    expect(r.bpm.slice(0, 14)).toEqual([70, 78, 79, 91, 83, 86, 83, 77, 80, 75, 90, 90, 85, 84]);
    expect(r.bpm.slice(15).every((v) => v === 0)).toBe(true);
  });

  it('HR history: empty day', () => {
    const c = new HrHistoryCollector();
    collect(c, 'hr_empty');
    expect(c.empty).toBe(true);
  });

  it('stress and HRV half-hour series', () => {
    const stress = collect(new HalfHourSeriesCollector(Op.StressHistory), 'stress_day0');
    expect(stress.slice(0, 3)).toEqual([0, 43, 33]);
    const hrv = collect(new HalfHourSeriesCollector(Op.HrvHistory), 'hrv_day1');
    const nz = hrv.filter(Boolean);
    expect(nz).toHaveLength(20);
    expect(Math.min(...nz)).toBe(30);
    expect(Math.max(...nz)).toBe(48);
  });

  it('sleep (V2)', () => {
    const [day] = decBigSleep(bigFrame('big_sleep', BigKind.Sleep));
    expect(day).toMatchObject({ daysAgo: 1, startMin: 382, endMin: 560 });
    expect(day.stages.map((s) => s.stage)).toEqual(['light', 'deep', 'rem', 'deep', 'light', 'rem', 'deep', 'rem', 'light']);
    expect(day.stages.reduce((s, x) => s + x.minutes, 0)).toBe(178);
  });

  it('SpO2 (V2)', () => {
    const days = decBigSpo2(bigFrame('big_spo2', BigKind.Spo2));
    expect(days.map((d) => d.daysAgo)).toEqual([1, 0]);
    expect(days[0].hourly[4]).toEqual({ hour: 4, min: 98, max: 98 });
  });

  it('temperature (V2)', () => {
    const [day] = decBigTemperature(bigFrame('big_temperature', BigKind.Temperature));
    expect(day.daysAgo).toBe(1);
    expect(day.celsius[8]).toBe(36.5);
    expect(day.celsius.filter((v) => v !== null)).toHaveLength(40);
  });

  it('legacy real-time HR 0x1E is rejected with 0x9E', () => {
    const err = ex.realtime_hr_legacy_unsupported.v1.map(fromHex).find((p) => isErrorResponse(p, Op.RealtimeHrLegacy));
    expect(err?.[1]).toBe(0xee);
  });

  it('real-time HR type 6 streams bpm', () => {
    const readings = ex.realtime_hr_type6.v1.map((h) => decMeasure(fromHex(h)));
    expect(readings.every((r) => r.type === 6 && r.error === 'ok')).toBe(true);
    expect(readings[1].value).toBe(71);
  });
});
