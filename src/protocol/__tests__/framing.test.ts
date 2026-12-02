import { describe, expect, it } from 'vitest';

import {
  BigDataAssembler,
  checksum,
  crc16Modbus,
  enc,
  fromHex,
  isValidPacket,
  makeBigPacket,
  makePacket,
  toHex,
  wallMidnightEpoch,
} from '..';

describe('V1 framing', () => {
  it('builds the battery request', () => {
    expect(toHex(enc.battery())).toBe('03' + '00'.repeat(14) + '03');
  });

  it('wraps the checksum at 8 bits', () => {
    const p = makePacket(0xff, [0x66, 0x66]);
    expect(p[15]).toBe((0xff + 0x66 + 0x66) & 0xff);
    expect(isValidPacket(p)).toBe(true);
    expect(checksum(p)).toBe(p[15]);
  });

  it('rejects payloads over 14 bytes', () => {
    expect(() => makePacket(0x01, new Array(15).fill(0))).toThrow(RangeError);
  });
});

describe('V2 framing', () => {
  it('matches the request bytes Gadgetbridge sends', () => {
    expect(toHex(enc.bigSleep())).toBe('bc270100ff00ff');
    expect(toHex(enc.bigSpo2())).toBe('bc2a0100ff00ff');
    expect(toHex(enc.bigTemperature(2))).toBe('bc2501003e8102'); // M0 capture (day before yesterday)
    expect(toHex(enc.bigTemperature(0)).slice(0, 4)).toBe('bc25');
  });

  it('computes CRC-16/MODBUS', () => {
    expect(crc16Modbus(fromHex('313233343536373839'))).toBe(0x4b37); // standard check value
  });

  it('reassembles frames split across notifications', () => {
    const payload = Array.from({ length: 40 }, (_, i) => i);
    const frame = makeBigPacket(0x27, payload);
    const a = new BigDataAssembler();
    expect(a.feed(frame.slice(0, 10))).toEqual([]);
    expect(a.feed(frame.slice(10, 25))).toEqual([]);
    const next = makeBigPacket(0x2a, [1]);
    const out = a.feed(Uint8Array.from([...frame.slice(25), ...next]));
    expect(out.map((f) => f.kind)).toEqual([0x27, 0x2a]);
    expect(out[0].crcOk).toBe(true);
    expect(Array.from(out[0].payload)).toEqual(payload);
  });

  it('flags a bad CRC and skips garbage before the magic byte', () => {
    const frame = makeBigPacket(0x25, [2, 3]);
    frame[frame.length - 1] ^= 0xff;
    const [f] = new BigDataAssembler().feed(Uint8Array.from([0x00, 0x11, ...frame]));
    expect(f.crcOk).toBe(false);
  });
});

describe('encoders', () => {
  it('encodes local time in BCD with the language byte', () => {
    const p = enc.setTime({ year: 2026, month: 11, day: 27, hour: 9, minute: 41, second: 5 });
    expect(toHex(p.slice(0, 8))).toBe('0126112709410501');
  });

  it('encodes the HR-history day as wall-clock midnight, little endian', () => {
    const ts = wallMidnightEpoch(2026, 11, 27);
    expect(ts).toBe(1795737600); // value echoed by the Y25 in M0
    expect(toHex(enc.hrHistory(ts).slice(0, 5))).toBe('1500c8086b');
  });

  it('rounds the HR log interval to 5..60 min', () => {
    expect(toHex(enc.hrLogWrite(true, 7).slice(0, 4))).toBe('16020105');
    expect(toHex(enc.hrLogWrite(false, 99).slice(0, 4))).toBe('1602023c');
  });

  it('encodes the user profile', () => {
    const p = enc.userPrefs({ age: 30, heightCm: 175, weightKg: 70, sex: 'male' });
    expect(toHex(p.slice(0, 8))).toBe('0a020000001eaf46');
  });

  it('encodes real-time HR (type 6) start and stop', () => {
    expect(toHex(enc.measureStart('realtimeHr').slice(0, 3))).toBe('690601');
    expect(toHex(enc.measureStop('realtimeHr').slice(0, 4))).toBe('6a060000');
  });
});
