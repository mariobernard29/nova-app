"""Unit tests for yawell.py. Run: python -m unittest -v (from tools/ble-probe)."""

import unittest
from datetime import datetime

import yawell as y


def pkt(*vals: int) -> bytes:
    """Build a 16-byte packet from leading bytes, with a valid checksum."""
    return y.make_packet(vals[0], bytes(vals[1:]))


class Framing(unittest.TestCase):
    def test_battery_request(self):
        # 0x03 with zero payload -> checksum 0x03.
        self.assertEqual(y.enc_battery().hex(), "03" + "00" * 14 + "03")

    def test_checksum_wraps(self):
        p = y.make_packet(0xFF, b"\x66\x66")
        self.assertEqual(p[15], (0xFF + 0x66 + 0x66) & 0xFF)
        self.assertTrue(y.is_valid_packet(p))

    def test_payload_limit(self):
        with self.assertRaises(ValueError):
            y.make_packet(0x01, bytes(15))

    def test_big_requests_match_known_bytes(self):
        # Exact request bytes used by Gadgetbridge.
        self.assertEqual(y.enc_big_sleep().hex(), "bc270100ff00ff")
        self.assertEqual(y.enc_big_spo2().hex(), "bc2a0100ff00ff")
        self.assertEqual(y.enc_big_temperature().hex(), "bc2501003e8102")

    def test_big_assembler_fragments(self):
        payload = bytes(range(40))
        frame = y.make_big_packet(0x27, payload)
        a = y.BigDataAssembler()
        self.assertEqual(a.feed(frame[:10]), [])
        self.assertEqual(a.feed(frame[10:25]), [])
        out = a.feed(frame[25:] + y.make_big_packet(0x2A, b"\x01"))
        self.assertEqual([f.kind for f in out], [0x27, 0x2A])
        self.assertTrue(out[0].crc_ok)
        self.assertEqual(out[0].payload, payload)

    def test_big_assembler_bad_crc(self):
        frame = bytearray(y.make_big_packet(0x25, b"\x02\x03"))
        frame[-1] ^= 0xFF
        (f,) = y.BigDataAssembler().feed(bytes(frame))
        self.assertFalse(f.crc_ok)


class Encoders(unittest.TestCase):
    def test_set_time_bcd(self):
        p = y.enc_set_time(datetime(2026, 11, 27, 9, 41, 5))
        self.assertEqual(p[:8].hex(), "01261127094105" + "01")

    def test_hr_history_le(self):
        self.assertEqual(y.enc_hr_history(0x6745_2301)[:5].hex(), "1501234567")

    def test_hr_log_write_rounds(self):
        self.assertEqual(y.enc_hr_log_write(True, 7)[:4].hex(), "16020105")
        self.assertEqual(y.enc_hr_log_write(False, 99)[:4].hex(), "1602023c")

    def test_activity_request(self):
        self.assertEqual(y.enc_activity_history(2)[:6].hex(), "43020f005f01")

    def test_user_prefs(self):
        p = y.enc_user_prefs(age=30, height_cm=175, weight_kg=70, gender=0)
        self.assertEqual(p[:8].hex(), "0a020000001eaf46")


class Decoders(unittest.TestCase):
    def test_battery(self):
        self.assertEqual(y.dec_battery(pkt(0x03, 87, 1)), {"level": 87, "charging": True})

    def test_device_event_live_activity_big_endian(self):
        d = y.dec_device_event(pkt(0x73, 0x12, 0x00, 0x1F, 0x40, 0x00, 0x01, 0xF4, 0x00, 0x13, 0x88))
        self.assertEqual(d, {"event": "live_activity", "steps": 8000, "kcal": 50.0, "distance_m": 5000})

    def test_capabilities_flags(self):
        b = [0] * 14
        b[0] = 1          # temperature
        b[3] = 0b0000_0010  # spo2, wechat bit clear -> wechat True
        b[8] = 1          # new sleep protocol
        b[13] = 0b0011_0000  # pressure + hrv
        c = y.dec_capabilities(pkt(0x01, *b))
        self.assertTrue(c["temperature"] and c["spo2"] and c["new_sleep_protocol"])
        self.assertTrue(c["pressure"] and c["hrv"] and c["wechat"])
        self.assertFalse(c["blood_pressure"])
        self.assertEqual(c["max_contacts"], 20)

    def test_hr_history_full_day(self):
        c = y.HrHistoryCollector()
        c.feed(pkt(0x15, 0, 24, 5))
        c.feed(pkt(0x15, 1, 0x00, 0x00, 0x00, 0x60, *([60] * 9)))
        for idx in range(2, 24):
            c.feed(pkt(0x15, idx, *([70] * 13)))
        self.assertTrue(c.done)
        r = c.result()
        self.assertEqual(r["timestamp"], 0x6000_0000)
        self.assertEqual(len(r["bpm"]), 288)
        self.assertEqual(r["bpm"][:10], [60] * 9 + [70])

    def test_hr_history_zeroes_future(self):
        c = y.HrHistoryCollector()
        c.feed(pkt(0x15, 0, 24, 5))
        c.feed(pkt(0x15, 1, 0x00, 0x00, 0x00, 0x00, *([80] * 9)))
        r = c.result(now_epoch=10 * 60)  # 00:10 -> slots 0,1,2 valid
        self.assertEqual(r["bpm"][:4], [80, 80, 80, 0])

    def test_hr_history_empty(self):
        c = y.HrHistoryCollector()
        c.feed(pkt(0x15, 0xFF))
        self.assertTrue(c.done and c.empty)

    def test_activity_records(self):
        c = y.ActivityCollector()
        c.feed(pkt(0x43, 0xF0, 0x05, 0x01))
        c.feed(pkt(0x43, 0x26, 0x11, 0x27, 33, 0, 2, 0x0A, 0x00, 0xE8, 0x03, 0x20, 0x03))
        self.assertFalse(c.done)
        c.feed(pkt(0x43, 0x26, 0x11, 0x27, 34, 1, 2, 0, 0, 0, 0, 0, 0))
        self.assertTrue(c.done)
        r = c.result()
        self.assertTrue(r["new_calorie_protocol"])
        self.assertEqual(r["records"][0], {
            "date": "2026-11-27", "quarter": 33, "time": "08:15",
            "kcal_raw": 10, "kcal": 0.1, "steps": 1000, "distance_m": 800,
        })

    def test_half_hour_series(self):
        c = y.HalfHourSeriesCollector(y.OP_HRV_HISTORY)
        c.feed(pkt(0x39, 0, 5))
        c.feed(pkt(0x39, 1, 0, *([50] * 12)))
        c.feed(pkt(0x39, 2, *([55] * 13)))
        c.feed(pkt(0x39, 3, *([60] * 13)))
        self.assertFalse(c.done)
        c.feed(pkt(0x39, 4, *([65] * 13)))
        self.assertTrue(c.done)
        s = c.result()
        self.assertEqual(len(s), 48)
        self.assertEqual((s[0], s[12], s[25], s[47]), (50, 55, 60, 65))

    def test_big_sleep(self):
        # 1 day: 23:00 -> 06:30, light 60, deep 90, rem 30, awake 10.
        stages = bytes([2, 60, 3, 90, 4, 30, 5, 10])
        day = bytes([0, 4 + len(stages)]) + (1380).to_bytes(2, "little") + (390).to_bytes(2, "little") + stages
        (d,) = y.dec_big_sleep(bytes([1]) + day)
        self.assertEqual(d["start_min"], -60)
        self.assertEqual([s["stage"] for s in d["stages"]], ["light", "deep", "rem", "awake"])
        self.assertEqual(d["stages"][1]["start_min"], 0)

    def test_big_spo2(self):
        day = bytes([0]) + bytes([96, 99] * 24)
        (d,) = y.dec_big_spo2(day)
        self.assertEqual(d["hourly"][5], {"hour": 5, "min": 96, "max": 99})

    def test_big_temperature(self):
        raw = [0] * 48
        raw[2] = 165  # 36.5 C
        (d,) = y.dec_big_temperature(bytes([0, 0x1E]) + bytes(raw))
        self.assertEqual(d["celsius_half_hourly"][2], 36.5)
        self.assertIsNone(d["celsius_half_hourly"][0])


if __name__ == "__main__":
    unittest.main()
