/**
 * Deterministic synthetic history for the fake band, plus encoders that pack it into the exact
 * byte formats the Y25 uses (inverse of the decoders in src/protocol). Same date ⇒ same data,
 * so re-syncs are idempotent and tests are stable.
 */
import { addDays, localDateOf, parseLocalDate, type LocalDate } from '@/lib/dates';
import { le32, makeBigPacket, makePacket, Op, toBcd, wallMidnightEpoch, type SleepStage } from '@/protocol';

export interface SimSleep {
  /** Minutes after local midnight of the wake-up day (negative = previous evening). */
  startMin: number;
  endMin: number;
  stages: { stage: SleepStage; minutes: number }[];
}

export interface SimDay {
  date: LocalDate;
  hr: number[]; // 288 × 5 min
  activity: { hour: number; steps: number; kcal: number; distanceM: number }[];
  hrv: number[]; // 48 × 30 min, ms
  stress: number[]; // 48 × 30 min
  spo2: { min: number; max: number }[]; // 24 h
  temp: (number | null)[]; // 48 × 30 min, °C
  sleep: SimSleep | null; // night ending this morning
}

/** mulberry32 seeded by the date string. */
function rng(seed: string) {
  let a = 0;
  for (const ch of seed) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) + 0x9e3779b9) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STAGE_CODE: Record<SleepStage, number> = { light: 2, deep: 3, rem: 4, awake: 5, unknown: 2 };

function simSleep(date: LocalDate): SimSleep {
  const r = rng(`sleep:${date}`);
  const startMin = -70 + Math.round(r() * 60); // 22:50–23:50
  const endMin = 380 + Math.round(r() * 70); // 06:20–07:30
  const stages: SimSleep['stages'] = [{ stage: 'awake', minutes: 4 + Math.round(r() * 10) }];
  let t = startMin + stages[0].minutes;
  for (let cycle = 0; t < endMin; cycle++) {
    const late = cycle >= 2;
    const plan: [SleepStage, number][] = [
      ['light', 25 + Math.round(r() * 20)],
      ['deep', late ? 5 + Math.round(r() * 10) : 25 + Math.round(r() * 20)],
      ['light', 10 + Math.round(r() * 10)],
      ['rem', late ? 20 + Math.round(r() * 15) : 8 + Math.round(r() * 10)],
    ];
    if (r() < 0.35) plan.push(['awake', 2 + Math.round(r() * 6)]);
    for (const [stage, m] of plan) {
      const minutes = Math.min(m, endMin - t);
      if (minutes <= 0) break;
      stages.push({ stage, minutes });
      t += minutes;
    }
  }
  return { startMin, endMin, stages };
}

/** Generates one local day; for today, everything after `now` is empty. */
export function simulateDay(date: LocalDate, now: Date): SimDay {
  const r = rng(`day:${date}`);
  const today = localDateOf(now);
  const nowMin = date === today ? now.getHours() * 60 + now.getMinutes() : date > today ? -1 : 1440;
  const sleep = simSleep(date);
  const sleepTonight = simSleep(addDays(date, 1));
  const asleep = (min: number) => min < sleep.endMin || min >= 1440 + sleepTonight.startMin;
  const workoutHour = r() < 0.6 ? 17 + Math.floor(r() * 3) : -1;

  const activity: SimDay['activity'] = [];
  for (let h = 0; h < 24; h++) {
    if (h * 60 >= nowMin) break; // the current hour is partial but present
    let steps = 0;
    if (!asleep(h * 60 + 30)) {
      steps = Math.round(150 + r() * 650);
      if (h === 8 || h === 13) steps += 900 + Math.round(r() * 900);
      if (h === workoutHour) steps += 3000 + Math.round(r() * 2500);
    }
    if (steps === 0 && r() < 0.7) continue;
    activity.push({
      hour: h,
      steps,
      kcal: Math.round((steps * 0.045 + 3 + r() * 4) * 100) / 100,
      distanceM: Math.round(steps * 0.72),
    });
  }
  const stepsAt = (h: number) => activity.find((a) => a.hour === h)?.steps ?? 0;

  const hr = Array.from({ length: 288 }, (_, i) => {
    const min = i * 5;
    if (min > nowMin) return 0;
    if (r() < 0.03) return 0; // occasional missed reading
    if (asleep(min)) return Math.round(50 + r() * 8 + (min < sleep.endMin && min > sleep.endMin - 60 ? 4 : 0));
    const h = Math.floor(min / 60);
    if (h === workoutHour) return Math.round(125 + r() * 30);
    return Math.round(64 + Math.min(30, stepsAt(h) / 60) + r() * 10);
  });

  const half = (fn: (slotMin: number) => number | null) =>
    Array.from({ length: 48 }, (_, i) => (i * 30 > nowMin ? null : fn(i * 30)));

  const hrv = half((m) => (asleep(m) ? Math.round(48 + r() * 25) : r() < 0.5 ? Math.round(30 + r() * 15) : 0)).map((v) => v ?? 0);
  const stress = half((m) => (asleep(m) ? 0 : Math.round(22 + r() * 40))).map((v) => v ?? 0);
  const temp = half((m) => Math.round((asleep(m) ? 36.3 + r() * 0.3 : 36.5 + r() * 0.4) * 10) / 10);
  const spo2 = Array.from({ length: 24 }, (_, h) => {
    if (h * 60 > nowMin) return { min: 0, max: 0 };
    const lo = 94 + Math.round(r() * 3);
    return { min: lo, max: Math.min(99, lo + 1 + Math.round(r() * 3)) };
  });

  return { date, hr, activity, hrv, stress, spo2, temp, sleep: sleep.endMin <= nowMin ? sleep : null };
}

// ---------------------------------------------------------------- byte encoders (inverse of decoders)

const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff];

/** 0x15 response: header + 1 packet with timestamp and 9 values + 13 values per packet (24 packets for 288 slots). */
export function hrHistoryPackets(date: LocalDate, bpm: number[]): Uint8Array[] {
  const { year, month, day } = parseLocalDate(date);
  const ts = wallMidnightEpoch(year, month, day);
  const data = [bpm.slice(0, 9)];
  for (let i = 9; i < bpm.length; i += 13) data.push(bpm.slice(i, i + 13));
  const total = data.length + 1;
  const out = [makePacket(Op.HrHistory, [0, total, 5])];
  out.push(makePacket(Op.HrHistory, [1, ...le32(ts), ...data[0]]));
  for (let k = 1; k < data.length; k++) out.push(makePacket(Op.HrHistory, [k + 1, ...data[k]]));
  return out;
}

export const emptyPacket = (op: number) => makePacket(op, [0xff]);

/** 0x43 response: header (count + new-calorie flag) then one record per hour. */
export function activityPackets(date: LocalDate, records: SimDay['activity']): Uint8Array[] {
  if (records.length === 0) return [emptyPacket(Op.ActivityHistory)];
  const { year, month, day } = parseLocalDate(date);
  const out = [makePacket(Op.ActivityHistory, [0xf0, records.length, 1])];
  records.forEach((r, i) =>
    out.push(
      makePacket(Op.ActivityHistory, [
        toBcd(year % 100),
        toBcd(month),
        toBcd(day),
        r.hour * 4,
        i,
        records.length,
        ...u16(Math.round(r.kcal * 100)),
        ...u16(r.steps),
        ...u16(r.distanceM),
      ]),
    ),
  );
  return out;
}

/** 0x37 / 0x39 response: header, then 12 values in packet 1 and 13 in packets 2–4. */
export function halfHourPackets(op: number, values: number[]): Uint8Array[] {
  if (values.every((v) => !v)) return [emptyPacket(op)];
  const v = [...values, 0, 0, 0];
  return [
    makePacket(op, [0, 5, 0x1e]),
    makePacket(op, [1, 0, ...v.slice(0, 12)]),
    makePacket(op, [2, ...v.slice(12, 25)]),
    makePacket(op, [3, ...v.slice(25, 38)]),
    makePacket(op, [4, ...v.slice(38, 51)]),
  ];
}

export function sleepFrame(days: { daysAgo: number; sleep: SimSleep }[]): Uint8Array {
  const payload = [days.length];
  for (const { daysAgo, sleep } of days) {
    const start = sleep.startMin < 0 ? sleep.startMin + 1440 : sleep.startMin;
    payload.push(daysAgo, 4 + sleep.stages.length * 2, ...u16(start), ...u16(sleep.endMin));
    for (const s of sleep.stages) payload.push(STAGE_CODE[s.stage], s.minutes);
  }
  return makeBigPacket(0x27, payload);
}

/** Oldest day first, ending with today (daysAgo 0). */
export function spo2Frame(days: { daysAgo: number; spo2: SimDay['spo2'] }[]): Uint8Array {
  const payload: number[] = [];
  for (const d of days) payload.push(d.daysAgo, ...d.spo2.flatMap((h) => [h.min, h.max]));
  return makeBigPacket(0x2a, payload);
}

export function temperatureFrame(days: { daysAgo: number; temp: SimDay['temp'] }[]): Uint8Array {
  const payload: number[] = [];
  for (const d of days) payload.push(d.daysAgo, 0x1e, ...d.temp.map((c) => (c === null ? 0 : Math.round((c - 20) * 10))));
  return makeBigPacket(0x25, payload);
}

/** Local date that a 0x15 request's wall-clock midnight refers to. */
export function dateOfWallMidnight(epoch: number): LocalDate {
  return new Date(epoch * 1000).toISOString().slice(0, 10);
}
