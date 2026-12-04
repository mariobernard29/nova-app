import { describe, expect, it } from 'vitest';

import { baselineOf, zScore } from '../baseline';
import {
  baselinesFrom,
  healthStatus,
  maxHrFor,
  minutesByMaxHrZone,
  midpointFromNoon,
  readinessScore,
  recoveryScore,
  restingHr,
  sleepNeed,
  sleepScore,
  strainFromTrimp,
  strainScore,
  trainingLoad,
  zoneWeight,
  type NightInputs,
  type SleepNightLite,
} from '../scores';

const nights = (n: number, f: (i: number) => Partial<NightInputs> = () => ({})): NightInputs[] =>
  Array.from({ length: n }, (_, i) => ({ hrv: 60 + (i % 3) - 1, rhr: 55 + (i % 2), temp: 36.5, spo2: 97, ...f(i) }));

/** Night from 23:00 to 07:00 local of a fixed date, made of [stage, minutes] blocks. */
function night(blocks: [SleepNightLite['segments'][number]['stage'], number][], startHour = 23, dayOffset = 0): SleepNightLite {
  const start = new Date(2026, 10, 20 + dayOffset, startHour, 0).getTime() / 1000;
  let t = start;
  const segments = blocks.map(([stage, minutes]) => {
    const s = { startTs: t, minutes, stage };
    t += minutes * 60;
    return s;
  });
  return { startTs: start, endTs: t, segments };
}

describe('baseline', () => {
  it('needs 4 nights and clips z to ±3 with an SD floor', () => {
    expect(baselineOf([60, 62, 58])).toBeNull();
    const b = baselineOf([60, 60, 60, 60])!;
    expect(b).toEqual({ mean: 60, sd: 0, n: 4 });
    expect(zScore(65, b, 5)).toBe(1); // sd floor 5 ms
    expect(zScore(200, b, 5)).toBe(3);
    expect(zScore(0, b, 5)).toBe(-3);
  });
});

describe('recovery', () => {
  const b = baselinesFrom(nights(10));

  it('is ~65 % with everything at baseline and calibrates without history', () => {
    expect(recoveryScore({ hrv: 60, rhr: 55.5, temp: 36.5, spo2: 97 }, b)!.score).toBe(65);
    expect(recoveryScore({ hrv: 60, rhr: 55, temp: 36.5, spo2: 97 }, baselinesFrom(nights(3)))).toBeNull();
    expect(recoveryScore({ hrv: null, rhr: 55, temp: null, spo2: null }, b)).toBeNull();
  });

  it('rises with HRV, falls with RHR and with any temperature deviation', () => {
    const at = (p: Partial<NightInputs>) => recoveryScore({ hrv: 60, rhr: 55.5, temp: 36.5, spo2: 97, ...p }, b)!.score;
    const hrvs = [40, 50, 60, 70, 80].map((hrv) => at({ hrv }));
    expect(hrvs).toEqual([...hrvs].sort((x, y) => x - y));
    expect(hrvs[4]).toBeGreaterThan(hrvs[0]);
    expect(at({ rhr: 62 })).toBeLessThan(at({ rhr: 52 }));
    expect(at({ temp: 37.2 })).toBeLessThan(at({}));
    expect(at({ temp: 35.8 })).toBeLessThan(at({}));
  });

  it('stays within 0–100 and maps zones', () => {
    const hi = recoveryScore({ hrv: 500, rhr: 30, temp: 36.5, spo2: 97 }, b)!;
    const lo = recoveryScore({ hrv: 5, rhr: 120, temp: 40, spo2: 97 }, b)!;
    expect(hi.score).toBeLessThanOrEqual(100);
    expect(hi.zone).toBe('high');
    expect(lo.score).toBeGreaterThanOrEqual(0);
    expect(lo.zone).toBe('low');
  });
});

describe('sleep', () => {
  const good = night([
    ['awake', 10],
    ['light', 60],
    ['deep', 60],
    ['light', 60],
    ['rem', 40],
    ['light', 90],
    ['deep', 30],
    ['rem', 50],
    ['light', 80],
  ]); // 470 min asleep, 480 in bed

  it('computes duration, efficiency, latency and stage minutes (golden)', () => {
    const r = sleepScore(good, [], null);
    expect(r).toMatchObject({ durationMin: 470, inBedMin: 480, latencyMin: 10, deepMin: 90, remMin: 90, needMin: 480 });
    expect(r.efficiency).toBeCloseTo(470 / 480, 5);
    expect(r.consistency).toBeNull();
    // 100 × (0.5·470/480 + 0.2·470/480 + 0.15·0.70 + 0.15·min(1, 180/188))
    expect(r.score).toBe(Math.round(100 * (0.5 * (470 / 480) + 0.2 * (470 / 480) + 0.15 * 0.7 + 0.15 * (180 / 188))));
  });

  it('rewards regular schedules and penalizes short nights', () => {
    const regular = [1, 2, 3, 4].map((d) =>
      night(
        [
          ['light', 240],
          ['deep', 120],
          ['rem', 120],
        ],
        23,
        -d,
      ),
    );
    const irregular = [1, 2, 3, 4].map((d) =>
      night(
        [
          ['light', 240],
          ['deep', 120],
          ['rem', 120],
        ],
        d % 2 ? 21 : 2,
        -d,
      ),
    );
    const reg = sleepScore(good, regular, null);
    const irr = sleepScore(good, irregular, null);
    expect(reg.consistency!).toBeGreaterThan(irr.consistency!);
    expect(reg.score).toBeGreaterThan(irr.score);
    const short = night([
      ['light', 150],
      ['deep', 60],
      ['rem', 30],
    ]);
    expect(sleepScore(short, [], null).score).toBeLessThan(sleepScore(good, [], null).score);
  });

  it('need grows with debt and with yesterday’s strain', () => {
    expect(sleepNeed(0, null)).toBe(480);
    expect(sleepNeed(200, null)).toBe(540);
    expect(sleepNeed(1000, null)).toBe(600); // debt extra capped at 120
    expect(sleepNeed(0, 15)).toBe(510);
  });

  it('midpoint is measured from noon so 23:00–07:00 is 15 h', () => {
    expect(midpointFromNoon(good)).toBeCloseTo(15 * 60 - 0, -1);
  });
});

describe('strain', () => {
  it('maps %HRR to Edwards zones', () => {
    expect([0.4, 0.55, 0.65, 0.75, 0.85, 0.95].map(zoneWeight)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('follows 21·(1 − e^(−TRIMP/260)) (golden)', () => {
    expect(strainFromTrimp(0)).toBe(0);
    expect(strainFromTrimp(170)).toBeCloseTo(10.0, 0);
    expect(strainFromTrimp(285)).toBeCloseTo(14.0, 0);
    expect(strainFromTrimp(505)).toBeCloseTo(18.0, 0);
    expect(strainFromTrimp(1e6)).toBe(21);
  });

  it('counts 5-min history samples, ignores light HR, and is monotonic', () => {
    // age 30 → max 187; rest 55 → span 132. 150 bpm ≈ 72 % HRR → Z3 (×3).
    const hour = (bpm: number) => Array.from({ length: 12 }, (_, i) => ({ ts: 1_000_000 + i * 300, bpm }));
    const run = strainScore({ hr: hour(150), hourlySteps: [], age: 30, restingHr: 55 });
    expect(run.trimp).toBe(180);
    expect(run.minutesByZone[2]).toBe(60);
    expect(strainScore({ hr: hour(80), hourlySteps: [], restingHr: 55 }).trimp).toBe(0);
    expect(strainScore({ hr: hour(165), hourlySteps: [], age: 30, restingHr: 55 }).score).toBeGreaterThan(run.score);
  });

  it('takes the larger of HR load and step-volume load per hour (v3)', () => {
    const steps = [{ hourStartTs: 3600 * 300, steps: 6000 }]; // (6000 − 100) / 100 = 59
    expect(strainScore({ hr: [], hourlySteps: steps }).trimp).toBe(59);
    const walkingHr = Array.from({ length: 12 }, (_, i) => ({ ts: 3600 * 300 + i * 300, bpm: 95 }));
    expect(strainScore({ hr: walkingHr, hourlySteps: steps, restingHr: 55 }).trimp).toBe(59); // HR below zones → steps win
    const run = Array.from({ length: 12 }, (_, i) => ({ ts: 3600 * 300 + i * 300, bpm: 165 }));
    const runTrimp = strainScore({ hr: run, hourlySteps: [], age: 30, restingHr: 55 }).trimp;
    expect(strainScore({ hr: run, hourlySteps: steps, age: 30, restingHr: 55 }).trimp).toBe(runTrimp); // not double-counted
    expect(strainScore({ hr: [], hourlySteps: [{ hourStartTs: 0, steps: 80 }] }).trimp).toBe(0); // basal shuffling
  });

  it('gives a spread-out 13.5k-step walking day a light-to-moderate Strain (real Y25 shape)', () => {
    // Hourly steps from the M0 fixture (2026-11-26): no hour above 1,605 steps.
    const hours = [152, 224, 20, 57, 613, 1244, 1221, 1019, 1605, 1239, 601, 879, 447, 881, 1299, 917, 869, 226];
    const r = strainScore({ hr: [], hourlySteps: hours.map((steps, k) => ({ hourStartTs: k * 3600, steps })) });
    expect(r.score).toBeGreaterThan(6);
    expect(r.score).toBeLessThan(10);
  });
});

describe('readiness', () => {
  it('weights recovery, sleep and load, with penalties and labels (golden)', () => {
    expect(readinessScore(80, 90, 50, { spo2: 97, tempDev: 0.1 })).toEqual({
      score: 80,
      label: 'good',
      load: 50,
      penalized: false,
    });
    expect(readinessScore(80, 90, 50, { spo2: 90, tempDev: 0 }).score).toBe(70);
    expect(readinessScore(80, 90, 50, { spo2: 97, tempDev: 0.8 }).penalized).toBe(true);
    expect(readinessScore(100, 100, 0, { spo2: null, tempDev: null })).toMatchObject({ score: 100, label: 'optimal' });
    expect(readinessScore(20, 30, 100, { spo2: null, tempDev: null }).label).toBe('attention');
  });

  it('training load is 50 when acute = chronic and grows with a hard week', () => {
    expect(trainingLoad(Array(28).fill(8))).toBe(50);
    expect(trainingLoad([...Array(7).fill(16), ...Array(21).fill(6)])).toBeGreaterThan(50);
    expect(trainingLoad([])).toBe(50);
  });
});

describe('resting HR and health monitor', () => {
  it('takes the lowest 30-min moving average', () => {
    const xs = [70, 68, 60, 52, 50, 51, 53, 58, 65].map((bpm, i) => ({ ts: i * 300, bpm }));
    // 30-min windows of six 5-min samples; the lowest is 60,52,50,51,53,58 → 54 (not the single minimum, 50).
    expect(restingHr(xs)).toBe(54);
  });

  it('flags values outside μ ± 1.5σ', () => {
    const b = baselineOf([55, 56, 54, 55, 55])!;
    expect(healthStatus(55, b, 2)).toBe('within');
    expect(healthStatus(60, b, 2)).toBe('elevated');
    expect(healthStatus(50, b, 2)).toBe('low');
    expect(healthStatus(55, null, 2)).toBe('calibrating');
    expect(healthStatus(null, b, 2)).toBe('no_data');
  });
});

describe('time in zones by % of max HR (display)', () => {
  it('buckets 5-min samples by %HRmax', () => {
    const max = maxHrFor(30); // 187
    const hr = [80, 100, 120, 140, 160, 180].map((bpm, k) => ({ ts: k * 300, bpm }));
    // 80 → <50 %, 100 → 53 % Z1, 120 → 64 % Z2, 140 → 75 % Z3, 160 → 86 % Z4, 180 → 96 % Z5
    expect(minutesByMaxHrZone(hr, max)).toEqual([5, 5, 5, 5, 5, 5]);
  });
});
