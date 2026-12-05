import type { BleTransport, Unsubscribe } from '@/ble/types';
import { parseLocalDate, type LocalDate } from '@/lib/dates';
import {
  ActivityCollector,
  alarmEnc,
  decodeAlarms,
  decBattery,
  decBigSleep,
  decBigSpo2,
  decBigTemperature,
  decCapabilities,
  decDeviceEvent,
  decMeasure,
  enc,
  HalfHourSeriesCollector,
  HrHistoryCollector,
  isErrorResponse,
  MeasureType,
  Op,
  UUID,
  wallClockOf,
  wallMidnightEpoch,
  type BandAlarm,
  type Capabilities,
  type DeviceEvent,
} from '@/protocol';

import {
  MeasureError,
  type ConnectOptions,
  type DeviceAdapter,
  type DeviceInfo,
  type DeviceSession,
  type HrSample,
  type SpotMeasurement,
  type UserProfile,
} from '../types';
import { TimeoutError, YawellChannel, type LogFn } from './channel';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class ProtocolError extends Error {}

class Y25Session implements DeviceSession {
  info: DeviceInfo;
  private listeners = new Set<(e: DeviceEvent) => void>();
  private unsubs: Unsubscribe[] = [];

  constructor(
    readonly id: string,
    private readonly transport: BleTransport,
    readonly channel: YawellChannel,
    info: DeviceInfo,
  ) {
    this.info = info;
  }

  addCleanup(u: Unsubscribe) {
    this.unsubs.push(u);
  }

  emit(e: DeviceEvent) {
    for (const l of this.listeners) l(e);
  }

  async battery() {
    const p = await this.channel.request(enc.battery());
    if (isErrorResponse(p, Op.Battery)) throw new ProtocolError('battery rejected');
    return decBattery(p);
  }

  async setTime(now = new Date()): Promise<Capabilities> {
    const p = await this.channel.request(enc.setTime(wallClockOf(now)));
    if (isErrorResponse(p, Op.SetTime)) throw new ProtocolError('set time rejected');
    const caps = decCapabilities(p);
    this.info = { ...this.info, capabilities: caps };
    return caps;
  }

  async setUserProfile(p: UserProfile) {
    await this.channel.request(enc.userPrefs(p), 3000).catch(() => undefined); // ack is optional
  }

  findDevice() {
    return this.channel.command(enc.findDevice());
  }

  async alarms(): Promise<BandAlarm[]> {
    const f = await this.channel.requestBig(alarmEnc.read(), 8000);
    if (!f.crcOk) throw new ProtocolError('alarms frame CRC mismatch');
    return decodeAlarms(f.payload).alarms;
  }

  async setAlarms(list: BandAlarm[]): Promise<void> {
    // The band echoes the write; some firmwares stay silent, so a missing echo is not an error.
    await this.channel.requestBig(alarmEnc.write(list), 6000).catch((e: Error) => {
      if (!(e instanceof TimeoutError)) throw e;
    });
  }

  liveHeartRate(onSample: (s: HrSample) => void) {
    const s = this.channel.stream(
      enc.measureStart('realtimeHr'),
      (p) => p[0] === Op.MeasureStart && p[1] === MeasureType.realtimeHr,
      (p) => {
        const r = decMeasure(p);
        onSample({ bpm: r.error === 'ok' ? r.value : 0, status: r.error });
      },
      enc.measureStop('realtimeHr'),
    );
    return { stop: () => s.stop() };
  }

  measureHeartRate({ timeoutMs = 45000 }: { timeoutMs?: number } = {}): SpotMeasurement {
    let settled = false;
    let resolve!: (v: number) => void;
    let reject!: (e: Error) => void;
    const result = new Promise<number>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const s = this.channel.stream(
      enc.measureStart('hr'),
      (p) => p[0] === Op.MeasureStart && p[1] === MeasureType.hr,
      (p) => {
        const r = decMeasure(p);
        if (r.error === 'ok' && r.value > 0) finish(null, r.value);
        else if (r.error === 'worn_incorrectly' || r.error === 'no_data') finish(new MeasureError(r.error));
      },
      enc.measureStop('hr'),
    );
    const timer = setTimeout(() => finish(new TimeoutError('spot hr')), timeoutMs);
    s.done.catch((e: Error) => finish(e));
    function finish(err: Error | null, bpm = 0) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      s.stop().catch(() => undefined);
      if (err) reject(err);
      else resolve(bpm);
    }
    return {
      result,
      cancel: async () => {
        finish(new MeasureError('cancelled'));
        await s.done.catch(() => undefined);
      },
    };
  }

  // ---------------------------------------------------------------- history

  async heartRateDay(date: LocalDate, now = new Date()) {
    const { year, month, day } = parseLocalDate(date);
    const w = wallClockOf(now);
    const nowWall = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) / 1000;
    const c = new HrHistoryCollector(nowWall);
    const r = await this.channel.collect(enc.hrHistory(wallMidnightEpoch(year, month, day)), c);
    return c.empty ? null : r;
  }

  async activityDay(daysAgo: number) {
    const c = new ActivityCollector();
    const r = await this.channel.collect(enc.activityHistory(daysAgo), c);
    return c.empty ? [] : r.records;
  }

  async hrvDay(daysAgo: number) {
    const c = new HalfHourSeriesCollector(Op.HrvHistory);
    const r = await this.channel.collect(enc.hrvHistory(daysAgo), c);
    return c.empty ? null : r;
  }

  async stressToday() {
    const c = new HalfHourSeriesCollector(Op.StressHistory);
    const r = await this.channel.collect(enc.stressHistory(), c);
    return c.empty ? null : r;
  }

  async sleepHistory() {
    const f = await this.channel.requestBig(enc.bigSleep());
    if (!f.crcOk) throw new ProtocolError('sleep frame CRC mismatch');
    return decBigSleep(f.payload);
  }

  async spo2History() {
    const f = await this.channel.requestBig(enc.bigSpo2());
    if (!f.crcOk) throw new ProtocolError('SpO2 frame CRC mismatch');
    return decBigSpo2(f.payload);
  }

  /**
   * V2 0x25: the request byte selects the day (0 = today, 1 = yesterday, …), one day per frame.
   * (M0 always sent 0x02 and therefore only ever saw the day before yesterday.)
   * Stops at the first day the band answers with a different day (out of its range) or no data.
   */
  async temperatureHistory(maxDaysBack = 6) {
    const days: ReturnType<typeof decBigTemperature> = [];
    for (let d = 0; d <= maxDaysBack; d++) {
      const f = await this.channel.requestBig(enc.bigTemperature(d));
      if (!f.crcOk) throw new ProtocolError('temperature frame CRC mismatch');
      const day = decBigTemperature(f.payload).find((x) => x.daysAgo === d);
      if (!day) break;
      days.push(day);
    }
    return days;
  }

  onEvent(cb: (e: DeviceEvent) => void): Unsubscribe {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async disconnect() {
    this.close();
    await this.transport.disconnect(this.id).catch(() => undefined);
  }

  close() {
    this.channel.close();
    for (const u of this.unsubs.splice(0)) u();
    this.listeners.clear();
  }
}

async function readString(t: BleTransport, id: string, svc: string, ch: string): Promise<string | null> {
  try {
    const b = await t.read(id, svc, ch);
    return (
      String.fromCharCode(...b)
        .replace(/\0+$/, '')
        .trim() || null
    );
  } catch {
    return null;
  }
}

export interface Y25AdapterOptions {
  log?: LogFn;
}

export function createY25Adapter(opts: Y25AdapterOptions = {}): DeviceAdapter {
  return {
    model: 'yawell-y25',
    displayName: 'Nova Band Y25',
    namePrefixes: ['Y25_'],
    matches: (r) => /^Y25_[0-9A-F]{4}$/i.test(r.name),

    async connect(t, id, { autoConnect = false, settleMs = 2000 }: ConnectOptions = {}) {
      await t.connect(id, { autoConnect });
      try {
        const services = await t.discover(id);
        if (!services.includes(UUID.uartService)) throw new ProtocolError('UART service not found: is this a Yawell device?');
        const hasBig = services.includes(UUID.bigService);
        await t.requestMtu(id, 247);

        let session: Y25Session | null = null;
        const channel = new YawellChannel(
          {
            writeV1: (p) => t.write(id, UUID.uartService, UUID.uartWrite, p, false),
            writeV2: (f) => t.write(id, UUID.bigService, UUID.bigWrite, f, false),
          },
          (p) => {
            if (p[0] === Op.DeviceEvent) session?.emit(decDeviceEvent(p));
            else if (p[0] === Op.Button) session?.emit({ event: 'button', code: p[1] });
          },
          opts.log,
        );

        const firmware = await readString(t, id, UUID.deviceInfoService, UUID.firmwareRevision);
        const hardware = await readString(t, id, UUID.deviceInfoService, UUID.hardwareRevision);
        session = new Y25Session(id, t, channel, { model: 'yawell-y25', firmware, hardware, capabilities: null });

        session.addCleanup(await t.subscribe(id, UUID.uartService, UUID.uartNotify, (d) => channel.handleV1(d)));
        if (hasBig) session.addCleanup(await t.subscribe(id, UUID.bigService, UUID.bigNotify, (d) => channel.handleV2(d)));

        if (settleMs > 0) await sleep(settleMs);
        await channel.request(enc.phoneName(), 3000).catch(() => undefined);
        await session.setTime();
        return session;
      } catch (e) {
        await t.disconnect(id).catch(() => undefined);
        throw e;
      }
    },
  };
}
