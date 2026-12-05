/**
 * Fake Y25 firmware: answers V1 commands with the same bytes the real band sent in M0.
 * History (0x15/0x43/V2) is simulated in M3; here: battery, time/capabilities, settings, find, live HR.
 */
import { addDays, localDateOf } from '@/lib/dates';
import { alarmEnc, BigKind, decodeAlarms, fromHex, makeBigPacket, makePacket, MeasureType, Op, u32le, UUID } from '@/protocol';

import {
  activityPackets,
  dateOfWallMidnight,
  emptyPacket,
  halfHourPackets,
  hrHistoryPackets,
  simulateDay,
  sleepFrame,
  spo2Frame,
  temperatureFrame,
  type SimDay,
} from './history';

export interface FakeY25Options {
  id?: string;
  name?: string;
  firmware?: string;
  battery?: number;
  /** Delay before replying (ms). */
  replyMs?: number;
  /** Real-time HR warm-up before non-zero values (ms). */
  hrWarmupMs?: number;
  /** Spot HR (0x69 type 1) warm-up before the first reading (ms). The real band takes ~26 s. */
  spotWarmupMs?: number;
  /** Clock used for synthetic history (tests pin it). */
  now?: () => Date;
  /** Days of history the band keeps (the Y25 keeps ~7). */
  historyDays?: number;
}

const MTU_PAYLOAD = 244;

// Capability bitmap the real Y25 returned to 0x01 in M0.
const CAPS_RESPONSE = fromHex('01010001020000000001002000003056');

export class FakeY25 {
  readonly id: string;
  readonly name: string;
  readonly firmware: string;
  readonly hardware = 'RS25_V1.0';
  advertising = true;
  battery: number;
  charging = false;
  /** Packets received, newest last (for tests). */
  readonly received: Uint8Array[] = [];
  findCount = 0;
  /** Simulate the band being worn loosely: measurements report error 1. */
  wornIncorrectly = false;
  /** Simulate a stalled sensor: the live stream stops sending packets. */
  stalled = false;
  private timers = new Map<number, ReturnType<typeof setInterval>>();
  private readonly replyMs: number;
  private readonly warmupMs: number;
  private readonly spotWarmupMs: number;
  private readonly now: () => Date;
  private readonly historyDays: number;
  /** History requests received, by opcode/kind (for tests). */
  readonly historyRequests: string[] = [];

  constructor(
    opts: FakeY25Options,
    private readonly notify: (characteristic: string, data: Uint8Array) => void,
  ) {
    this.id = opts.id ?? 'MO:CK:Y2:5N:46:2E';
    this.name = opts.name ?? 'Y25_462E';
    this.firmware = opts.firmware ?? 'RS25_1.00.29_251106';
    this.battery = opts.battery ?? 82;
    this.replyMs = opts.replyMs ?? 40;
    this.warmupMs = opts.hrWarmupMs ?? 4000;
    this.spotWarmupMs = opts.spotWarmupMs ?? 8000;
    this.now = opts.now ?? (() => new Date());
    this.historyDays = opts.historyDays ?? 7;
  }

  /** Synthetic day `daysAgo` back, or null if older than the band keeps. */
  day(daysAgo: number): SimDay | null {
    if (daysAgo < 0 || daysAgo >= this.historyDays) return null;
    const now = this.now();
    return simulateDay(addDays(localDateOf(now), -daysAgo), now);
  }

  alarms: import('@/protocol').BandAlarm[] = [];

  private replyAll(packets: Uint8Array[]) {
    for (const p of packets) this.reply(p);
  }

  private replyBig(frame: Uint8Array) {
    for (let i = 0; i < frame.length; i += MTU_PAYLOAD) {
      const chunk = frame.slice(i, i + MTU_PAYLOAD);
      const send = () => this.notify(UUID.bigNotify, chunk);
      if (this.replyMs > 0) setTimeout(send, this.replyMs);
      else queueMicrotask(send);
    }
  }

  private receiveBig(data: Uint8Array) {
    const kind = data[1];
    this.historyRequests.push(`big:${kind.toString(16)}`);
    const days = Array.from({ length: this.historyDays }, (_, i) => this.historyDays - 1 - i) // oldest first
      .map((daysAgo) => ({ daysAgo, d: this.day(daysAgo)! }));
    if (kind === BigKind.Sleep)
      return this.replyBig(sleepFrame(days.filter((x) => x.d.sleep).map((x) => ({ daysAgo: x.daysAgo, sleep: x.d.sleep! }))));
    if (kind === BigKind.Spo2) return this.replyBig(spo2Frame(days.map((x) => ({ daysAgo: x.daysAgo, spo2: x.d.spo2 }))));
    if (kind === BigKind.Alarms) {
      // Keeps the list like the band would; a read answers op 0x01 + the stored records.
      const payload = data.slice(6);
      if (payload[0] === 0x02) this.alarms = decodeAlarms(payload).alarms;
      const stored = alarmEnc.write(this.alarms).slice(6);
      stored[0] = payload[0] ?? 0x01;
      return this.replyBig(makeBigPacket(BigKind.Alarms, stored));
    }
    if (kind === BigKind.Temperature) {
      // Like the real Y25: the request byte selects one day; out-of-range days answer with today.
      const want = data[6] ?? 0;
      const d = this.day(want) ? want : 0;
      return this.replyBig(temperatureFrame([{ daysAgo: d, temp: this.day(d)!.temp }]));
    }
  }

  private reply(p: Uint8Array) {
    const send = () => this.notify(UUID.uartNotify, p);
    if (this.replyMs > 0) setTimeout(send, this.replyMs);
    else queueMicrotask(send);
  }

  receive(characteristic: string, data: Uint8Array) {
    this.received.push(data);
    if (characteristic === UUID.bigWrite) return this.receiveBig(data);
    if (characteristic !== UUID.uartWrite) return;
    const op = data[0];
    switch (op) {
      case Op.HrHistory: {
        const date = dateOfWallMidnight(u32le(data, 1));
        const daysAgo = Math.round((Date.parse(localDateOf(this.now())) - Date.parse(date)) / 86_400_000);
        this.historyRequests.push(`hr:${daysAgo}`);
        const d = this.day(daysAgo);
        return this.replyAll(d && d.hr.some(Boolean) ? hrHistoryPackets(d.date, d.hr) : [emptyPacket(Op.HrHistory)]);
      }
      case Op.ActivityHistory: {
        this.historyRequests.push(`activity:${data[1]}`);
        const d = this.day(data[1]);
        return this.replyAll(d ? activityPackets(d.date, d.activity) : [emptyPacket(Op.ActivityHistory)]);
      }
      case Op.HrvHistory: {
        const daysAgo = u32le(data, 1);
        this.historyRequests.push(`hrv:${daysAgo}`);
        return this.replyAll(halfHourPackets(Op.HrvHistory, this.day(daysAgo)?.hrv ?? []));
      }
      case Op.StressHistory:
        this.historyRequests.push('stress');
        return this.replyAll(halfHourPackets(Op.StressHistory, this.day(0)?.stress ?? []));
      case Op.Battery:
        return this.reply(makePacket(Op.Battery, [this.battery, this.charging ? 1 : 0]));
      case Op.SetTime:
        this.reply(fromHex('2ff40000000000000000000000000023'));
        return this.reply(CAPS_RESPONSE);
      case Op.PhoneName:
        return this.reply(makePacket(Op.PhoneName));
      case Op.UserPrefs:
        return this.reply(makePacket(Op.UserPrefs, [0x02]));
      case Op.HrLogSetting:
        return this.reply(makePacket(Op.HrLogSetting, [0x01, 1, 5]));
      case Op.FindDevice:
        this.findCount++;
        return;
      case Op.RealtimeHrLegacy:
        return this.reply(makePacket(0x9e, [0xee]));
      case Op.MeasureStart:
        if (data[1] === MeasureType.realtimeHr) this.startMeasure(MeasureType.realtimeHr, 1000, this.warmupMs);
        else if (data[1] === MeasureType.hr) this.startMeasure(MeasureType.hr, 500, this.spotWarmupMs);
        else this.reply(makePacket(Op.MeasureStart, [data[1], 2, 0])); // no data
        return;
      case Op.MeasureStop:
        return this.stopMeasure(data[1]);
      default:
        return this.reply(makePacket(op | 0x80, [0xee]));
    }
  }

  private startMeasure(type: number, everyMs: number, warmupMs: number) {
    this.stopMeasure(type);
    const t0 = Date.now();
    let phase = 0;
    const tick = () => {
      if (this.stalled) return;
      if (this.wornIncorrectly) return this.notify(UUID.uartNotify, makePacket(Op.MeasureStart, [type, 1, 0]));
      phase += 0.15;
      const warm = Date.now() - t0 >= warmupMs;
      const bpm = warm ? Math.round(68 + 4 * Math.sin(phase) + Math.random() * 2) : 0;
      this.notify(UUID.uartNotify, makePacket(Op.MeasureStart, [type, 0, bpm]));
    };
    this.timers.set(type, setInterval(tick, everyMs));
  }

  private stopMeasure(type?: number) {
    for (const [t, timer] of this.timers) {
      if (type !== undefined && t !== type) continue;
      clearInterval(timer);
      this.timers.delete(t);
    }
  }

  /** True while a measurement of `type` is running (for tests). */
  measuring(type: number) {
    return this.timers.has(type);
  }

  onDisconnect() {
    this.stopMeasure();
  }

  /** Push a battery event (0x73 0C) like the real band does. */
  emitBattery(level: number, charging = false) {
    this.battery = level;
    this.charging = charging;
    this.notify(UUID.uartNotify, makePacket(Op.DeviceEvent, [0x0c, level, charging ? 1 : 0]));
  }
}
