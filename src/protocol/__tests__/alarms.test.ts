import { describe, expect, it } from 'vitest';

import { alarmEnc, daysFromMask, daysMask, decodeAlarms, encodeAlarmRecord, MAX_BAND_ALARMS } from '../alarms';
import { decDeviceEvent } from '../decoders';
import { crc16Modbus } from '../framing';

describe('band alarms (V2 0x2C)', () => {
  it('encodes a record: len, flags (enabled + weekdays), minutes LE, ASCII name', () => {
    // 06:45 on weekdays, label with an accent that the band cannot show.
    const r = encodeAlarmRecord({ enabled: true, hour: 6, minute: 45, days: [0, 1, 2, 3, 4], label: 'Café' });
    expect(r).toEqual([8, 0x80 | 0x1f, 405 & 0xff, 405 >> 8, 0x43, 0x61, 0x66, 0x65]);
  });

  it('builds a valid write frame and caps it at the band slots', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ enabled: true, hour: i, minute: 0, days: [] }));
    const f = alarmEnc.write(many);
    expect(f[0]).toBe(0xbc);
    expect(f[1]).toBe(0x2c);
    const payload = f.slice(6);
    expect(f[2] | (f[3] << 8)).toBe(payload.length);
    expect(f[4] | (f[5] << 8)).toBe(crc16Modbus(payload));
    expect(payload[0]).toBe(0x02);
    expect(payload[1]).toBe(MAX_BAND_ALARMS);
  });

  it('round-trips through the decoder', () => {
    const alarms = [
      { enabled: true, hour: 22, minute: 30, days: [5, 6], label: 'Dormir' },
      { enabled: false, hour: 7, minute: 5, days: [] },
    ];
    const payload = alarmEnc.write(alarms).slice(6);
    expect(decodeAlarms(payload)).toEqual({ op: 2, alarms });
  });

  it('weekday masks', () => {
    expect(daysMask([0, 6])).toBe(0b1000001);
    expect(daysFromMask(0b0100010)).toEqual([1, 5]);
  });

  it('tolerates truncated answers', () => {
    expect(decodeAlarms([0x01, 2, 4, 0x80, 0x10]).alarms).toEqual([]);
  });
});

describe('Y25 captures (2026-12-05)', () => {
  const hex = (h: string) => Array.from(h.match(/../g)!, (b) => parseInt(b, 16));

  it('decodes the list the band returned (named + unnamed record)', () => {
    expect(decodeAlarms(hex('010206819001414204822001')).alarms).toEqual([
      { enabled: true, days: [0], hour: 6, minute: 40, label: 'AB' },
      { enabled: true, days: [1], hour: 4, minute: 48 },
    ]);
  });

  it('encodes the write the band accepted and rang (all days, 11:45)', () => {
    const w = alarmEnc.write([{ enabled: true, hour: 11, minute: 45, days: [0, 1, 2, 3, 4, 5, 6] }]);
    expect(Array.from(w.slice(6))).toEqual(hex('020104ffc102'));
  });

  it('reads the alarm-ringing event', () => {
    expect(decDeviceEvent(hex('733400000000000000000000000000a7'))).toEqual({ event: 'alarm_ring' });
  });
});
