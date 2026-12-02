import { afterEach, describe, expect, it } from 'vitest';

import { ActivityCollector, enc, makePacket, Op, toHex } from '@/protocol';

import { MockTransport } from '../mock/MockTransport';
import { MeasureError } from '../types';
import { backoffMs } from '../reconnect';
import { YawellChannel, TimeoutError } from '../yawell/channel';
import { createY25Adapter } from '../yawell/Y25Adapter';

const fast = { latencyMs: 0, replyMs: 0, hrWarmupMs: 0, spotWarmupMs: 600 };
const sessions: { disconnect(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((s) => s.disconnect()));
});

async function connected(t = new MockTransport(fast)) {
  const s = await createY25Adapter().connect(t, t.device.id, { settleMs: 0 });
  sessions.push(s);
  return { t, s };
}

describe('Y25 adapter against the fake band', () => {
  it('matches Y25 advertising names only', () => {
    const a = createY25Adapter();
    expect(a.matches({ name: 'Y25_462E' })).toBe(true);
    expect(a.matches({ name: 'Y27_462E' })).toBe(false);
    expect(a.matches({ name: 'JBL PartyBox 130' })).toBe(false);
  });

  it('connects: device info, phone name, local time and capabilities', async () => {
    const { t, s } = await connected();
    expect(s.info).toMatchObject({ model: 'yawell-y25', firmware: 'RS25_1.00.29_251106', hardware: 'RS25_V1.0' });
    expect(s.info.capabilities).toMatchObject({ temperature: true, spo2: true, hrv: true });
    expect(t.device.received.map((p) => p[0])).toEqual([Op.PhoneName, Op.SetTime]);
  });

  it('reads the battery', async () => {
    const { s } = await connected(new MockTransport({ ...fast, battery: 64 }));
    expect(await s.battery()).toEqual({ level: 64, charging: false });
  });

  it('forwards battery events (0x73 0C)', async () => {
    const { t, s } = await connected();
    const events: unknown[] = [];
    s.onEvent((e) => events.push(e));
    t.device.emitBattery(15, true);
    expect(events).toEqual([{ event: 'battery', level: 15, charging: true }]);
  });

  it('streams live HR with 0x69 type 6 and stops with 0x6A 06', async () => {
    const { t, s } = await connected();
    const bpm: number[] = [];
    const live = s.liveHeartRate((v) => {
      expect(v.status).toBe('ok');
      bpm.push(v.bpm);
    });
    await new Promise((r) => setTimeout(r, 2200));
    await live.stop();
    expect(bpm.length).toBeGreaterThanOrEqual(2);
    expect(bpm.every((v) => v > 50 && v < 90)).toBe(true);
    expect(toHex(t.device.received.at(-1)!.slice(0, 2))).toBe('6a06');
    expect(t.device.measuring(6)).toBe(false);
  }, 5000);

  it('reports loose wear during live HR', async () => {
    const { t, s } = await connected();
    t.device.wornIncorrectly = true;
    const got: string[] = [];
    const live = s.liveHeartRate((v) => got.push(`${v.status}:${v.bpm}`));
    await new Promise((r) => setTimeout(r, 1200));
    await live.stop();
    expect(got[0]).toBe('worn_incorrectly:0');
  }, 5000);

  it('measures spot HR with 0x69 01 01, ignores warm-up zeros and stops with 0x6A 01', async () => {
    const { t, s } = await connected();
    const bpm = await s.measureHeartRate().result;
    expect(bpm).toBeGreaterThan(50);
    expect(bpm).toBeLessThan(90);
    const sent = t.device.received.map((p) => toHex(p.slice(0, 3)));
    expect(sent).toContain('690101');
    await new Promise((r) => setTimeout(r, 20));
    expect(toHex(t.device.received.at(-1)!.slice(0, 2))).toBe('6a01');
    expect(t.device.measuring(1)).toBe(false);
  }, 5000);

  it('rejects spot HR when the band is worn loosely', async () => {
    const { t, s } = await connected();
    t.device.wornIncorrectly = true;
    await expect(s.measureHeartRate().result).rejects.toMatchObject({ reason: 'worn_incorrectly' });
  }, 5000);

  it('cancels a spot measurement and frees the channel', async () => {
    const { s } = await connected();
    const m = s.measureHeartRate();
    const outcome = m.result.catch((e) => e);
    await m.cancel();
    expect(await outcome).toBeInstanceOf(MeasureError);
    expect(await s.battery()).toMatchObject({ level: 82 }); // channel usable again
  }, 5000);

  it('times out a spot measurement that never produces a reading', async () => {
    const { t, s } = await connected();
    t.device.stalled = true;
    await expect(s.measureHeartRate({ timeoutMs: 300 }).result).rejects.toThrow(TimeoutError);
  }, 5000);

  it('queues requests behind a live stream and runs them after stop', async () => {
    const { s } = await connected();
    const live = s.liveHeartRate(() => undefined);
    let battery: unknown = null;
    const pending = s.battery().then((b) => (battery = b));
    await new Promise((r) => setTimeout(r, 100));
    expect(battery).toBeNull();
    await live.stop();
    await pending;
    expect(battery).toMatchObject({ level: 82 });
  }, 5000);

  it('reads temperature one day per request (0x25 byte = days ago)', async () => {
    const { t, s } = await connected();
    const days = await s.temperatureHistory(3);
    expect(days.map((d) => d.daysAgo)).toEqual([0, 1, 2, 3]);
    expect(t.device.received.filter((p) => p[0] === 0xbc && p[1] === 0x25).map((p) => p[6])).toEqual([0, 1, 2, 3]);
  });

  it('stops reading temperature when the band runs out of days', async () => {
    const { s } = await connected(new MockTransport({ ...fast, historyDays: 2 }));
    expect((await s.temperatureHistory()).map((d) => d.daysAgo)).toEqual([0, 1]);
  });

  it('sends find device', async () => {
    const { t, s } = await connected();
    await s.findDevice();
    expect(t.device.findCount).toBe(1);
  });

  it('fails cleanly when the band is not advertising', async () => {
    const t = new MockTransport(fast);
    t.device.advertising = false;
    await expect(createY25Adapter().connect(t, t.device.id, { settleMs: 0 })).rejects.toThrow('Device not found');
  });

  it('reports a dropped connection', async () => {
    const { t } = await connected();
    const dropped: string[] = [];
    t.onDisconnect((id) => dropped.push(id));
    t.dropConnection();
    expect(dropped).toEqual([t.device.id]);
    expect(await t.isConnected(t.device.id)).toBe(false);
  });
});

describe('YawellChannel', () => {
  it('serializes requests and matches by opcode', async () => {
    const sent: number[] = [];
    let ch!: YawellChannel;
    ch = new YawellChannel({
      writeV1: async (p) => {
        sent.push(p[0]);
        // answer out of order relative to the noise packet
        queueMicrotask(() => {
          ch.handleV1(makePacket(0x73, [0x01]));
          ch.handleV1(makePacket(p[0], [p[0]]));
        });
      },
      writeV2: async () => {},
    });
    const [a, b] = await Promise.all([ch.request(enc.battery()), ch.request(enc.goalsRead())]);
    expect(a[0]).toBe(Op.Battery);
    expect(b[0]).toBe(Op.Goals);
    expect(sent).toEqual([Op.Battery, Op.Goals]);
  });

  it('times out and keeps working afterwards', async () => {
    let answer = false;
    let ch!: YawellChannel;
    ch = new YawellChannel({
      writeV1: async (p) => {
        if (answer) queueMicrotask(() => ch.handleV1(makePacket(p[0], [1])));
      },
      writeV2: async () => {},
    });
    await expect(ch.request(enc.battery(), 30)).rejects.toBeInstanceOf(TimeoutError);
    answer = true;
    expect((await ch.request(enc.battery(), 30))[1]).toBe(1);
  });

  it('collects a multi-packet history', async () => {
    let ch!: YawellChannel;
    ch = new YawellChannel({
      writeV1: async () =>
        queueMicrotask(() => {
          ch.handleV1(makePacket(0x43, [0xf0, 0x05, 0x01]));
          ch.handleV1(makePacket(0x43, [0x26, 0x11, 0x27, 32, 0, 1, 100, 0, 200, 0, 150, 0]));
        }),
      writeV2: async () => {},
    });
    const r = await ch.collect(enc.activityHistory(0), new ActivityCollector(), 100, 500);
    expect(r.records).toEqual([{ date: '2026-11-27', quarter: 32, steps: 200, kcal: 1, distanceM: 150 }]);
  });
});

describe('reconnect backoff', () => {
  it('doubles and caps at 60 s', () => {
    const max = (n: number) => backoffMs(n, () => 1);
    expect([0, 1, 2, 3, 6, 10].map(max)).toEqual([1000, 2000, 4000, 8000, 60000, 60000]);
    expect(backoffMs(3, () => 0)).toBe(4000);
  });
});
