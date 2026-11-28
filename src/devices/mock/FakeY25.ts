/**
 * Fake Y25 firmware: answers V1 commands with the same bytes the real band sent in M0.
 * History (0x15/0x43/V2) is simulated in M3; here: battery, time/capabilities, settings, find, live HR.
 */
import { fromHex, makePacket, MeasureType, Op, UUID } from '@/protocol';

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
}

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
  }

  private reply(p: Uint8Array) {
    const send = () => this.notify(UUID.uartNotify, p);
    if (this.replyMs > 0) setTimeout(send, this.replyMs);
    else queueMicrotask(send);
  }

  receive(characteristic: string, data: Uint8Array) {
    this.received.push(data);
    if (characteristic !== UUID.uartWrite) return; // V2 history: M3
    const op = data[0];
    switch (op) {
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
