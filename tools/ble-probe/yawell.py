"""Yawell / Colmi protocol: pure encoders and decoders (no BLE, no I/O).

Written from the spec in docs/PLAN.md section 2 (clean-room; no Gadgetbridge code).
Byte offsets are given over the whole 16-byte packet (index 0 = opcode).
Everything here is meant to be ported 1:1 to src/protocol/ in TypeScript.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

# --------------------------------------------------------------------------- GATT

UART_SERVICE = "6e40fff0-b5a3-f393-e0a9-e50e24dcca9e"
UART_WRITE = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
UART_NOTIFY = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"

BIG_SERVICE = "de5bf728-d711-4e47-af26-65e3012a5dc7"
BIG_WRITE = "de5bf72a-d711-4e47-af26-65e3012a5dc7"
BIG_NOTIFY = "de5bf729-d711-4e47-af26-65e3012a5dc7"

DEVICE_INFO_SERVICE = "0000180a-0000-1000-8000-00805f9b34fb"
FW_REVISION = "00002a26-0000-1000-8000-00805f9b34fb"
HW_REVISION = "00002a27-0000-1000-8000-00805f9b34fb"

# --------------------------------------------------------------------------- opcodes

OP_SET_TIME = 0x01
OP_BUTTON = 0x02
OP_BATTERY = 0x03
OP_PHONE_NAME = 0x04
OP_DISPLAY_PREFS = 0x05
OP_POWER = 0x08
OP_USER_PREFS = 0x0A
OP_BLINK = 0x10
OP_HR_HISTORY = 0x15
OP_HR_LOG_SETTING = 0x16
OP_REALTIME_HR = 0x1E
OP_GOALS = 0x21
OP_SPO2_SETTING = 0x2C
OP_PACKET_SIZE = 0x2F
OP_STRESS_SETTING = 0x36
OP_STRESS_HISTORY = 0x37
OP_HRV_SETTING = 0x38
OP_HRV_HISTORY = 0x39
OP_TEMP_SETTING = 0x3A
OP_ACTIVITY_HISTORY = 0x43
OP_FIND_DEVICE = 0x50
OP_MEASURE_START = 0x69
OP_MEASURE_STOP = 0x6A
OP_PUSH_MESSAGE = 0x72
OP_DEVICE_EVENT = 0x73
OP_FACTORY_RESET = 0xFF

BIG_MAGIC = 0xBC
BIG_TEMPERATURE = 0x25
BIG_SLEEP = 0x27
BIG_SPO2 = 0x2A
BIG_ALARMS = 0x2C

MEASURE_TYPES = {"hr": 1, "bp": 2, "spo2": 3, "fatigue": 4, "realtime_hr": 6, "pressure": 8, "hrv": 10}
SLEEP_STAGES = {0x02: "light", 0x03: "deep", 0x04: "rem", 0x05: "awake"}

# --------------------------------------------------------------------------- framing


def checksum(data: bytes) -> int:
    return sum(data[:15]) & 0xFF


def make_packet(op: int, payload: bytes = b"") -> bytes:
    if len(payload) > 14:
        raise ValueError(f"payload too long: {len(payload)} > 14")
    body = bytes([op]) + payload + bytes(14 - len(payload))
    return body + bytes([checksum(body)])


def is_valid_packet(pkt: bytes) -> bool:
    return len(pkt) == 16 and checksum(pkt) == pkt[15]


def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if crc & 1 else crc >> 1
    return crc


def make_big_packet(kind: int, payload: bytes) -> bytes:
    n = len(payload)
    crc = crc16_modbus(payload)
    return bytes([BIG_MAGIC, kind, n & 0xFF, n >> 8, crc & 0xFF, crc >> 8]) + payload


@dataclass
class BigFrame:
    kind: int
    payload: bytes
    crc_ok: bool

    @property
    def raw(self) -> bytes:
        n = len(self.payload)
        crc = crc16_modbus(self.payload)
        return bytes([BIG_MAGIC, self.kind, n & 0xFF, n >> 8, crc & 0xFF, crc >> 8]) + self.payload


class BigDataAssembler:
    """Reassembles V2 frames split over several notifications."""

    def __init__(self) -> None:
        self._buf = bytearray()

    def feed(self, chunk: bytes) -> list[BigFrame]:
        self._buf += chunk
        frames: list[BigFrame] = []
        while True:
            # Resync: drop bytes until a magic byte.
            while self._buf and self._buf[0] != BIG_MAGIC:
                self._buf.pop(0)
            if len(self._buf) < 6:
                break
            n = self._buf[2] | (self._buf[3] << 8)
            if len(self._buf) < n + 6:
                break
            kind = self._buf[1]
            crc = self._buf[4] | (self._buf[5] << 8)
            payload = bytes(self._buf[6 : 6 + n])
            del self._buf[: 6 + n]
            frames.append(BigFrame(kind, payload, crc16_modbus(payload) == crc))
        return frames


# --------------------------------------------------------------------------- helpers


def to_bcd(v: int) -> int:
    if not 0 <= v < 100:
        raise ValueError(v)
    return ((v // 10) << 4) | (v % 10)


def from_bcd(b: int) -> int:
    return (b >> 4) * 10 + (b & 0x0F)


def u16le(b: bytes, i: int) -> int:
    return b[i] | (b[i + 1] << 8)


def u24le(b: bytes, i: int) -> int:
    return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)


def u24be(b: bytes, i: int) -> int:
    return (b[i] << 16) | (b[i + 1] << 8) | b[i + 2]


def u32le(b: bytes, i: int) -> int:
    return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)


def le32(v: int) -> bytes:
    return int(v).to_bytes(4, "little")


# --------------------------------------------------------------------------- encoders


def enc_set_time(t: datetime, language: int | None = 1) -> bytes:
    """`t` is sent as-is: pass local wall-clock or UTC; that is what M0 decides."""
    p = bytes(map(to_bcd, (t.year % 2000, t.month, t.day, t.hour, t.minute, t.second)))
    if language is not None:
        p += bytes([language])
    return make_packet(OP_SET_TIME, p)


def enc_battery() -> bytes:
    return make_packet(OP_BATTERY)


def enc_phone_name(name: bytes = b"NV", major: int = 2, minor: int = 10) -> bytes:
    return make_packet(OP_PHONE_NAME, bytes([major, minor]) + name[:12])


def enc_user_prefs(
    *, age: int, height_cm: int, weight_kg: int, gender: int = 0, h12: bool = False, imperial: bool = False
) -> bytes:
    """gender: 0 male, 1 female, 2 other."""
    return make_packet(
        OP_USER_PREFS,
        bytes([0x02, int(h12), int(imperial), gender, age, height_cm, weight_kg, 0, 0, 0]),
    )


def enc_hr_history(day_epoch: int) -> bytes:
    return make_packet(OP_HR_HISTORY, le32(day_epoch))


def enc_hr_log_read() -> bytes:
    return make_packet(OP_HR_LOG_SETTING, b"\x01")


def enc_hr_log_write(enabled: bool, minutes: int) -> bytes:
    minutes = max(5, min(60, round(minutes / 5) * 5))
    return make_packet(OP_HR_LOG_SETTING, bytes([0x02, 1 if enabled else 2, minutes]))


def enc_realtime_hr(action: str) -> bytes:
    return make_packet(OP_REALTIME_HR, bytes([{"start": 1, "stop": 2, "continue": 3}[action]]))


def enc_goals_read() -> bytes:
    return make_packet(OP_GOALS, b"\x01")


def enc_toggle_read(op: int) -> bytes:
    """Read for 0x2C SpO2, 0x36 stress, 0x38 HRV."""
    return make_packet(op, b"\x01")


def enc_toggle_write(op: int, enabled: bool) -> bytes:
    return make_packet(op, bytes([0x02, int(enabled)]))


def enc_temp_setting_read() -> bytes:
    return make_packet(OP_TEMP_SETTING, b"\x03\x01")


def enc_temp_setting_write(enabled: bool) -> bytes:
    return make_packet(OP_TEMP_SETTING, bytes([0x03, 0x02, int(enabled)]))


def enc_stress_history() -> bytes:
    return make_packet(OP_STRESS_HISTORY)


def enc_hrv_history(days_ago: int) -> bytes:
    return make_packet(OP_HRV_HISTORY, le32(days_ago))


def enc_activity_history(day_offset: int) -> bytes:
    return make_packet(OP_ACTIVITY_HISTORY, bytes([day_offset, 0x0F, 0x00, 0x5F, 0x01]))


def enc_find_device() -> bytes:
    return make_packet(OP_FIND_DEVICE, b"\x55\xaa")


def enc_measure_start(kind: str, action: int = 1) -> bytes:
    return make_packet(OP_MEASURE_START, bytes([MEASURE_TYPES[kind], action]))


def enc_measure_stop(kind: str) -> bytes:
    return make_packet(OP_MEASURE_STOP, bytes([MEASURE_TYPES[kind], 0, 0]))


def enc_big_sleep() -> bytes:
    return make_big_packet(BIG_SLEEP, b"\xff")


def enc_big_spo2() -> bytes:
    return make_big_packet(BIG_SPO2, b"\xff")


def enc_big_temperature() -> bytes:
    return make_big_packet(BIG_TEMPERATURE, b"\x02")


# --------------------------------------------------------------------------- decoders (single packet)


def dec_battery(p: bytes) -> dict:
    return {"level": p[1], "charging": p[2] == 1}


def dec_capabilities(p: bytes) -> dict:
    """Response to 0x01. Bit layout as read from colmi_r02_client set_time.py."""
    b = p[1:]
    return {
        "temperature": b[0] == 1,
        "plate": b[1] == 1,
        "custom_wallpaper": bool(b[3] & 1),
        "spo2": bool(b[3] & 2),
        "blood_pressure": bool(b[3] & 4),
        "feature": bool(b[3] & 8),
        "one_key_check": bool(b[3] & 16),
        "weather": bool(b[3] & 32),
        "wechat": not (b[3] & 64),
        "avatar": bool(b[3] & 128),
        "new_sleep_protocol": b[8] == 1,
        "max_watch_faces": b[9],
        "contacts": bool(b[10] & 1),
        "music_lyrics": bool(b[10] & 2),
        "gps": bool(b[10] & 8),
        "manual_hr": bool(b[11] & 1),
        "music": bool(b[11] & 16),
        "blood_sugar": bool(b[11] & 128),
        "max_contacts": 20 if b[12] == 0 else b[12] * 10,
        "bp_setting": bool(b[13] & 2),
        "pressure": bool(b[13] & 16),
        "hrv": bool(b[13] & 32),
    }


def dec_hr_log_setting(p: bytes) -> dict:
    return {"enabled": p[2] == 1, "minutes": p[3]}


def dec_toggle(p: bytes) -> dict:
    return {"enabled": p[2] == 1}


def dec_temp_setting(p: bytes) -> dict:
    return {"enabled": p[3] == 1}


def dec_goals(p: bytes) -> dict:
    return {
        "steps": u24le(p, 2),
        "kcal": u24le(p, 5),
        "distance_m": u24le(p, 8),
        "sport_min": u16le(p, 11),
        "sleep_min": u16le(p, 13),
    }


def dec_realtime_hr(p: bytes) -> int:
    return p[1]


def dec_measure(p: bytes) -> dict:
    errors = {0: "ok", 1: "worn_incorrectly", 2: "no_data"}
    return {"type": p[1], "error": errors.get(p[2], f"err{p[2]}"), "value": p[3]}


def dec_device_event(p: bytes) -> dict:
    sub = p[1]
    names = {0x01: "new_hr", 0x03: "new_spo2", 0x04: "new_steps", 0x0C: "battery", 0x12: "live_activity"}
    out: dict = {"event": names.get(sub, f"unknown_0x{sub:02x}")}
    if sub == 0x0C:
        out.update(level=p[2], charging=p[3] == 1)
    elif sub == 0x12:
        out.update(steps=u24be(p, 2), kcal=u24be(p, 5) / 10, distance_m=u24be(p, 8))
    return out


# --------------------------------------------------------------------------- multi-packet collectors


class Collector:
    """Accumulates V1 packets of one history request until `done`."""

    op: int

    def __init__(self) -> None:
        self.packets: list[bytes] = []
        self.done = False
        self.empty = False

    def feed(self, p: bytes) -> bool:
        if p[0] != self.op:
            return False
        self.packets.append(p)
        self._on_packet(p)
        return True

    def _on_packet(self, p: bytes) -> None:  # pragma: no cover
        raise NotImplementedError

    def result(self):  # pragma: no cover
        raise NotImplementedError


class HrHistoryCollector(Collector):
    """0x15: 288 slots of 5 min from the requested midnight."""

    op = OP_HR_HISTORY

    def __init__(self) -> None:
        super().__init__()
        self.total = None
        self.interval = 5
        self.timestamp = None
        self.slots: list[int] = []

    def _on_packet(self, p: bytes) -> None:
        idx = p[1]
        if idx == 0xFF:
            self.empty = self.done = True
        elif idx == 0:
            self.total, self.interval = p[2], p[3] or 5
        elif idx == 1:
            self.timestamp = u32le(p, 2)
            self.slots += list(p[6:15])
        else:
            self.slots += list(p[2:15])
        if self.total is not None and idx == self.total - 1:
            self.done = True

    def result(self, now_epoch: int | None = None) -> dict:
        slots = self.slots[: 1440 // self.interval]
        if now_epoch is not None and self.timestamp is not None:
            # Slots after "now" can hold stale values from an older day.
            for i in range(len(slots)):
                if self.timestamp + i * self.interval * 60 > now_epoch:
                    slots[i] = 0
        return {"timestamp": self.timestamp, "interval_min": self.interval, "bpm": slots}


class HalfHourSeriesCollector(Collector):
    """0x37 stress (today) and 0x39 HRV (days ago): 48 slots of 30 min."""

    def __init__(self, op: int) -> None:
        super().__init__()
        self.op = op
        self.slots: list[int] = []

    def _on_packet(self, p: bytes) -> None:
        idx = p[1]
        if idx == 0xFF:
            self.empty = self.done = True
        elif idx == 1:
            self.slots += list(p[3:15])
        elif idx >= 2:
            self.slots += list(p[2:15])
        if len(self.slots) >= 48 or idx == 4:
            self.done = True

    def result(self) -> list[int]:
        return self.slots[:48]


class ActivityCollector(Collector):
    """0x43: one record per quarter hour."""

    op = OP_ACTIVITY_HISTORY

    def __init__(self) -> None:
        super().__init__()
        self.new_calorie_protocol = False
        self.records: list[dict] = []

    def _on_packet(self, p: bytes) -> None:
        if p[1] == 0xFF:
            self.empty = self.done = True
            return
        if p[1] == 0xF0:
            self.new_calorie_protocol = p[3] == 1
            return
        q = p[4]
        raw = u16le(p, 7)
        rec = {
            "date": f"20{from_bcd(p[1]):02d}-{from_bcd(p[2]):02d}-{from_bcd(p[3]):02d}",
            "quarter": q,
            "time": f"{q // 4:02d}:{q % 4 * 15:02d}",
            "kcal_raw": raw,
            # Y25 (flag set): raw x 10 = calories -> raw / 100 kcal. Matches goals (0x21) being in cal.
            "kcal": raw / 100 if self.new_calorie_protocol else raw / 1000,
            "steps": u16le(p, 9),
            "distance_m": u16le(p, 11),
        }
        self.records.append(rec)
        if p[5] == p[6] - 1:
            self.done = True

    def result(self) -> dict:
        return {"new_calorie_protocol": self.new_calorie_protocol, "records": self.records}


# --------------------------------------------------------------------------- big-data decoders


def dec_big_spo2(payload: bytes) -> list[dict]:
    days, i = [], 0
    while i + 49 <= len(payload):
        days_ago = payload[i]
        pairs = payload[i + 1 : i + 49]
        hourly = [{"hour": h, "min": pairs[2 * h], "max": pairs[2 * h + 1]} for h in range(24)]
        days.append({"days_ago": days_ago, "hourly": hourly})
        i += 49
        if days_ago == 0:
            break
    return days


def dec_big_sleep(payload: bytes) -> list[dict]:
    if not payload:
        return []
    n_days, i, out = payload[0], 1, []
    for _ in range(n_days):
        if i + 6 > len(payload):
            break
        days_ago, day_bytes = payload[i], payload[i + 1]
        start, end = u16le(payload, i + 2), u16le(payload, i + 4)
        if start > end:
            start -= 1440  # began the previous evening
        stages, j = [], i + 6
        t = start
        for _ in range((day_bytes - 4) // 2):
            code, minutes = payload[j], payload[j + 1]
            stages.append({"start_min": t, "minutes": minutes, "stage": SLEEP_STAGES.get(code, f"0x{code:02x}")})
            t += minutes
            j += 2
        out.append({"days_ago": days_ago, "start_min": start, "end_min": end, "stages": stages})
        i += 2 + day_bytes
    return out


def dec_big_temperature(payload: bytes) -> list[dict]:
    days, i = [], 0
    while i + 50 <= len(payload):
        days_ago, unknown = payload[i], payload[i + 1]
        raw = payload[i + 2 : i + 50]
        values = [None if r == 0 else round(r / 10 + 20, 1) for r in raw]  # 48 half-hours
        days.append({"days_ago": days_ago, "unknown": unknown, "celsius_half_hourly": values})
        i += 50
    return days


@dataclass
class DecodedNotification:
    channel: str
    op: int
    name: str
    data: dict | list | int | None = None
    valid: bool = True
    extra: dict = field(default_factory=dict)


SINGLE_DECODERS = {
    OP_BATTERY: ("battery", dec_battery),
    OP_SET_TIME: ("capabilities", dec_capabilities),
    OP_HR_LOG_SETTING: ("hr_log_setting", dec_hr_log_setting),
    OP_SPO2_SETTING: ("spo2_setting", dec_toggle),
    OP_STRESS_SETTING: ("stress_setting", dec_toggle),
    OP_HRV_SETTING: ("hrv_setting", dec_toggle),
    OP_TEMP_SETTING: ("temp_setting", dec_temp_setting),
    OP_GOALS: ("goals", dec_goals),
    OP_REALTIME_HR: ("realtime_hr", dec_realtime_hr),
    OP_MEASURE_START: ("measure", dec_measure),
    OP_DEVICE_EVENT: ("device_event", dec_device_event),
}


def describe_v1(p: bytes) -> DecodedNotification:
    """Best-effort one-packet decode, for logging."""
    valid = is_valid_packet(p)
    op = p[0] if p else -1
    if op in SINGLE_DECODERS and len(p) >= 16:
        name, fn = SINGLE_DECODERS[op]
        try:
            return DecodedNotification("v1", op, name, fn(p), valid)
        except Exception as e:  # noqa: BLE001
            return DecodedNotification("v1", op, name, None, valid, {"decode_error": str(e)})
    return DecodedNotification("v1", op, f"op_0x{op:02x}", None, valid)
