"""NŌVA M0 probe: talk to a Yawell Y25 from a PC with bleak.

Usage (from tools/ble-probe, with the venv active):
    python probe.py scan
    python probe.py m0                      # full safe checklist + report
    python probe.py battery | settings | gatt
    python probe.py settime --mode local|utc
    python probe.py history --type hr --days 0 1 --tzmode local|utc
    python probe.py live-hr --seconds 30
    python probe.py spot --kind hr|spo2|hrv
    python probe.py find
    python probe.py listen --seconds 60
    python probe.py raw 03                  # V1: hex payload incl. opcode, checksum added
    python probe.py raw --big 27ff          # V2: kind + payload, header/CRC added

Every command accepts --address; otherwise the first "Y25_" device found is used
(and remembered in captures/.last_device). Every byte sent or received is appended
to captures/<session>.jsonl; m0 also writes captures/<session>_report.md.

Nothing here writes user data to the band except `settime` / m0 (clock) and the
optional `--profile` flag of m0. Factory reset and power off are deliberately absent.
"""

from __future__ import annotations

import argparse
import asyncio
import calendar
import json
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from bleak import BleakClient, BleakScanner

import yawell as y

HERE = Path(__file__).resolve().parent
CAPTURES = HERE / "captures"
LAST_DEVICE = CAPTURES / ".last_device"
NAME_PREFIX = "Y25_"


# --------------------------------------------------------------------------- logging


class CaptureLog:
    def __init__(self, label: str) -> None:
        CAPTURES.mkdir(exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        self.session = f"{stamp}_{label}"
        self.path = CAPTURES / f"{self.session}.jsonl"
        self._f = self.path.open("a", encoding="utf-8")
        self.step = "init"

    def write(self, direction: str, channel: str, data: bytes, decoded=None, note: str | None = None) -> None:
        rec = {
            "t": round(time.time(), 3),
            "step": self.step,
            "dir": direction,
            "channel": channel,
            "hex": data.hex(),
        }
        if decoded is not None:
            rec["decoded"] = decoded
        if note:
            rec["note"] = note
        self._f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        self._f.flush()

    def close(self) -> None:
        self._f.close()


def show(msg: str) -> None:
    print(msg, flush=True)


# --------------------------------------------------------------------------- session


class Session:
    def __init__(self, client: BleakClient, log: CaptureLog) -> None:
        self.c = client
        self.log = log
        self.v1: asyncio.Queue[bytes] = asyncio.Queue()
        self.v2: asyncio.Queue[y.BigFrame] = asyncio.Queue()
        self.assembler = y.BigDataAssembler()
        self.has_big = False
        self.unsolicited: list[dict] = []

    # notifications ------------------------------------------------------
    def _on_v1(self, _sender, data: bytearray) -> None:
        b = bytes(data)
        d = y.describe_v1(b)
        self.log.write("rx", "v1", b, {"name": d.name, "data": d.data, "valid": d.valid})
        if b and b[0] in (y.OP_DEVICE_EVENT, y.OP_BUTTON, y.OP_PACKET_SIZE):
            self.unsolicited.append({"step": self.log.step, "hex": b.hex(), "name": d.name, "data": d.data})
            show(f"  · evento {d.name}: {d.data if d.data is not None else b.hex()}")
        self.v1.put_nowait(b)

    def _on_v2(self, _sender, data: bytearray) -> None:
        b = bytes(data)
        self.log.write("rx", "v2-chunk", b)
        for f in self.assembler.feed(b):
            self.log.write("rx", "v2-frame", f.raw, {"kind": f"0x{f.kind:02x}", "len": len(f.payload), "crc_ok": f.crc_ok})
            self.v2.put_nowait(f)

    async def start(self) -> None:
        await self.c.start_notify(y.UART_NOTIFY, self._on_v1)
        if self.c.services.get_characteristic(y.BIG_NOTIFY):
            await self.c.start_notify(y.BIG_NOTIFY, self._on_v2)
            self.has_big = True

    # writes -------------------------------------------------------------
    async def send(self, pkt: bytes) -> None:
        self.log.write("tx", "v1", pkt)
        await self.c.write_gatt_char(y.UART_WRITE, pkt, response=False)

    async def send_big(self, frame: bytes) -> None:
        self.log.write("tx", "v2", frame)
        try:
            await self.c.write_gatt_char(y.BIG_WRITE, frame, response=False)
        except Exception:  # noqa: BLE001 - some stacks only allow write-with-response
            await self.c.write_gatt_char(y.BIG_WRITE, frame, response=True)

    def drain(self) -> None:
        while not self.v1.empty():
            self.v1.get_nowait()
        while not self.v2.empty():
            self.v2.get_nowait()

    # request helpers ----------------------------------------------------
    async def request_one(self, pkt: bytes, timeout: float = 5.0) -> bytes | None:
        """Send and wait for the first packet with the same opcode (or opcode|0x80 = error)."""
        self.drain()
        await self.send(pkt)
        deadline = time.monotonic() + timeout
        while (left := deadline - time.monotonic()) > 0:
            try:
                p = await asyncio.wait_for(self.v1.get(), left)
            except asyncio.TimeoutError:
                break
            if p and p[0] in (pkt[0], pkt[0] | 0x80):
                return p
        return None

    async def request_collect(self, pkt: bytes, collector: y.Collector, idle: float = 8.0, total: float = 30.0) -> str:
        self.drain()
        await self.send(pkt)
        end = time.monotonic() + total
        while not collector.done:
            left = min(idle, end - time.monotonic())
            if left <= 0:
                return "timeout"
            try:
                p = await asyncio.wait_for(self.v1.get(), left)
            except asyncio.TimeoutError:
                return "timeout" if not collector.packets else "partial"
            collector.feed(p)
        return "empty" if collector.empty else "ok"

    async def request_big(self, frame: bytes, timeout: float = 20.0) -> y.BigFrame | None:
        if not self.has_big:
            return None
        self.drain()
        await self.send_big(frame)
        try:
            while True:
                f = await asyncio.wait_for(self.v2.get(), timeout)
                if f.kind == frame[1]:
                    return f
        except asyncio.TimeoutError:
            return None


# --------------------------------------------------------------------------- device discovery


async def scan(timeout: float, show_all: bool) -> list[tuple[str, str, int]]:
    found = await BleakScanner.discover(timeout=timeout, return_adv=True)
    rows = []
    for addr, (dev, adv) in found.items():
        name = adv.local_name or dev.name or ""
        if show_all or name.startswith(NAME_PREFIX):
            rows.append((addr, name, adv.rssi))
    rows.sort(key=lambda r: -r[2])
    return rows


async def resolve_address(address: str | None) -> str:
    if address:
        return address
    show(f"Buscando un dispositivo '{NAME_PREFIX}*' (10 s)…")
    rows = await scan(10.0, False)
    if rows:
        addr, name, rssi = rows[0]
        show(f"Encontrado {name} {addr} (RSSI {rssi})")
        CAPTURES.mkdir(exist_ok=True)
        LAST_DEVICE.write_text(addr)
        return addr
    if LAST_DEVICE.exists():
        addr = LAST_DEVICE.read_text().strip()
        show(f"No apareció en el escaneo; intento con el último conocido {addr}")
        return addr
    sys.exit(
        "No se encontró la pulsera. ¿Está cerca, encendida y desconectada de QRing?\n"
        "Cierra QRing en el teléfono (o apaga el Bluetooth del teléfono) y vuelve a intentar."
    )


async def connect(address: str | None, label: str):
    addr = await resolve_address(address)
    log = CaptureLog(label)
    show(f"Conectando a {addr}…  (capturas en {log.path})")
    last_err: Exception | None = None
    for attempt in range(1, 4):
        client = BleakClient(addr, timeout=20.0, winrt={"use_cached_services": False})
        try:
            await client.connect()
            await asyncio.sleep(1.5)  # let Windows finish service discovery before writing CCCDs
            s = Session(client, log)
            await s.start()
            return client, s
        except Exception as e:  # noqa: BLE001
            last_err = e
            log.write("err", "connect", b"", note=f"attempt {attempt}: {e!r}; connected={client.is_connected}")
            show(f"  intento {attempt} falló: {e} (¿conectado? {client.is_connected})")
            try:
                await client.disconnect()
            except Exception:  # noqa: BLE001
                pass
            await asyncio.sleep(3.0)
    log.close()
    raise SystemExit(f"No se pudo suscribir a las notificaciones: {last_err}")


# --------------------------------------------------------------------------- steps


async def step_device_info(s: Session) -> dict:
    s.log.step = "device_info"
    out = {}
    for key, uuid in (("firmware", y.FW_REVISION), ("hardware", y.HW_REVISION)):
        try:
            raw = await s.c.read_gatt_char(uuid)
            out[key] = bytes(raw).decode("utf-8", "replace").strip("\x00")
        except Exception as e:  # noqa: BLE001
            out[key] = f"<error: {e}>"
    try:
        out["mtu"] = s.c.mtu_size
    except Exception:  # noqa: BLE001
        pass
    out["big_data_service"] = s.has_big
    return out


def gatt_dump(s: Session) -> list[dict]:
    services = []
    for svc in s.c.services:
        services.append({
            "uuid": svc.uuid,
            "description": svc.description,
            "characteristics": [{"uuid": ch.uuid, "properties": ch.properties} for ch in svc.characteristics],
        })
    return services


def day_epoch(d: date, tzmode: str) -> int:
    """Midnight of `d` as uint32. local = local wall clock encoded as if UTC (GB); utc = real UTC midnight (colmi)."""
    if tzmode == "local":
        return calendar.timegm(datetime(d.year, d.month, d.day).timetuple())
    if tzmode == "utc-of-local":
        return int(datetime(d.year, d.month, d.day).astimezone().timestamp())
    return calendar.timegm(datetime(d.year, d.month, d.day, tzinfo=timezone.utc).timetuple())


def now_epoch(tzmode: str) -> int:
    if tzmode == "local":
        return calendar.timegm(datetime.now().timetuple())
    return int(time.time())


async def do_settime(s: Session, mode: str) -> dict:
    s.log.step = f"settime_{mode}"
    t = datetime.now() if mode == "local" else datetime.now(timezone.utc).replace(tzinfo=None)
    p = await s.request_one(y.enc_set_time(t))
    res = {"sent": t.isoformat(timespec="seconds"), "mode": mode}
    if p is None:
        res["status"] = "timeout"
    else:
        res["status"] = "ok"
        res["capabilities_raw"] = p.hex()
        res["capabilities"] = y.dec_capabilities(p)
    return res


async def do_settings(s: Session) -> dict:
    out = {}
    reads = [
        ("hr_log", y.enc_hr_log_read(), y.dec_hr_log_setting),
        ("spo2_auto", y.enc_toggle_read(y.OP_SPO2_SETTING), y.dec_toggle),
        ("stress_auto", y.enc_toggle_read(y.OP_STRESS_SETTING), y.dec_toggle),
        ("hrv_auto", y.enc_toggle_read(y.OP_HRV_SETTING), y.dec_toggle),
        ("temp_auto", y.enc_temp_setting_read(), y.dec_temp_setting),
        ("goals", y.enc_goals_read(), y.dec_goals),
    ]
    for name, pkt, dec in reads:
        s.log.step = f"setting_{name}"
        p = await s.request_one(pkt)
        out[name] = {"status": "timeout"} if p is None else {"status": "ok", "raw": p.hex(), "value": dec(p)}
        show(f"  {name}: {out[name].get('value', out[name]['status'])}")
    return out


async def do_history(s: Session, kind: str, days: list[int], tzmode: str) -> dict:
    today = date.today()
    out: dict = {}
    if kind == "activity":
        for d in days:
            s.log.step = f"activity_d{d}"
            c = y.ActivityCollector()
            st = await s.request_collect(y.enc_activity_history(d), c)
            r = c.result()
            out[str(d)] = {"status": st, "packets": len(c.packets), **r,
                           "steps_total": sum(x["steps"] for x in r["records"])}
            show(f"  actividad día -{d}: {st}, {len(r['records'])} cuartos, {out[str(d)]['steps_total']} pasos")
    elif kind == "hr":
        for d in days:
            s.log.step = f"hr_d{d}_{tzmode}"
            c = y.HrHistoryCollector()
            req = day_epoch(today - timedelta(days=d), tzmode)
            st = await s.request_collect(y.enc_hr_history(req), c)
            r = c.result(now_epoch(tzmode) if d == 0 else None)
            nz = [v for v in r["bpm"] if v]
            out[str(d)] = {"status": st, "requested_ts": req, "packets": len(c.packets), **r,
                           "samples": len(nz), "min": min(nz, default=None), "max": max(nz, default=None)}
            show(f"  FC día -{d} ({tzmode}): {st}, {len(nz)} muestras, ts pedido {req} / devuelto {r['timestamp']}")
    elif kind in ("stress", "hrv"):
        op = y.OP_STRESS_HISTORY if kind == "stress" else y.OP_HRV_HISTORY
        for d in ([0] if kind == "stress" else days):
            s.log.step = f"{kind}_d{d}"
            c = y.HalfHourSeriesCollector(op)
            pkt = y.enc_stress_history() if kind == "stress" else y.enc_hrv_history(d)
            st = await s.request_collect(pkt, c)
            vals = c.result()
            out[str(d)] = {"status": st, "packets": len(c.packets), "values": vals,
                           "samples": sum(1 for v in vals if v)}
            show(f"  {kind} día -{d}: {st}, {out[str(d)]['samples']} muestras")
    elif kind in ("spo2", "sleep", "temp"):
        s.log.step = f"big_{kind}"
        frame = {"spo2": y.enc_big_spo2, "sleep": y.enc_big_sleep, "temp": y.enc_big_temperature}[kind]()
        f = await s.request_big(frame)
        if not s.has_big:
            out = {"status": "no_big_data_service"}
        elif f is None:
            out = {"status": "timeout"}
        else:
            dec = {"spo2": y.dec_big_spo2, "sleep": y.dec_big_sleep, "temp": y.dec_big_temperature}[kind]
            try:
                parsed = dec(f.payload)
                out = {"status": "ok" if parsed else "empty", "crc_ok": f.crc_ok, "len": len(f.payload), "days": parsed}
            except Exception as e:  # noqa: BLE001
                out = {"status": "decode_error", "error": str(e), "payload": f.payload.hex()}
        show(f"  {kind}: {out['status']}" + (f", {len(out.get('days', []))} días" if "days" in out else ""))
    return out


async def do_live_hr(s: Session, seconds: int) -> dict:
    """Y25: 0x1E -> 0x9E EE (unsupported). 0x69 type 1 is a ~30 s spot test.
    0x69 type 6 streams 1 Hz continuously after ~11 s warm-up until 0x6A 06."""
    s.log.step = "live_hr_0x69_t6"
    s.drain()
    await s.send(y.enc_measure_start("realtime_hr"))
    values, first_valid = [], None
    t0 = time.monotonic()
    while time.monotonic() - t0 < seconds:
        try:
            p = await asyncio.wait_for(s.v1.get(), 1.0)
        except asyncio.TimeoutError:
            continue
        if p[0] == y.OP_MEASURE_START and p[1] == y.MEASURE_TYPES["realtime_hr"]:
            v = p[3]
            values.append(v)
            if v and first_valid is None:
                first_valid = round(time.monotonic() - t0, 1)
            if v:
                show(f"  ♥ {v} bpm")
    await s.send(y.enc_measure_stop("realtime_hr"))
    nz = [v for v in values if v]
    dur = time.monotonic() - t0
    return {"status": "ok" if nz else "no_value", "count": len(values), "nonzero": len(nz),
            "warmup_s": first_valid, "rate_hz": round(len(values) / dur, 2), "values": values}


async def do_live_hr_1e(s: Session, seconds: int) -> dict:
    s.log.step = "live_hr_0x1e"
    s.drain()
    await s.send(y.enc_realtime_hr("start"))
    values, since_continue = [], 0
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            p = await asyncio.wait_for(s.v1.get(), 3.0)
        except asyncio.TimeoutError:
            continue
        if p[0] == y.OP_REALTIME_HR:
            values.append(p[1])
            since_continue += 1
            show(f"  ♥ {p[1]} bpm")
            if since_continue >= 30:
                await s.send(y.enc_realtime_hr("continue"))
                since_continue = 0
    await s.send(y.enc_realtime_hr("stop"))
    nz = [v for v in values if v]
    return {"status": "ok" if nz else ("zeros" if values else "no_packets"), "count": len(values),
            "nonzero": len(nz), "values": values}


async def do_spot(s: Session, kind: str, seconds: int = 40) -> dict:
    s.log.step = f"spot_{kind}"
    s.drain()
    await s.send(y.enc_measure_start(kind))
    readings = []
    end = time.monotonic() + seconds
    while time.monotonic() < end and len([r for r in readings if r["value"]]) < 6:
        try:
            p = await asyncio.wait_for(s.v1.get(), 3.0)
        except asyncio.TimeoutError:
            continue
        if p[0] == y.OP_MEASURE_START:
            r = y.dec_measure(p)
            readings.append(r)
            show(f"  {kind}: {r}")
    await s.send(y.enc_measure_stop(kind))
    vals = [r["value"] for r in readings if r["value"]]
    return {"status": "ok" if vals else ("no_value" if readings else "no_packets"), "readings": readings,
            "last": vals[-1] if vals else None}


async def do_listen(s: Session, seconds: int) -> dict:
    s.log.step = "listen"
    show(f"Escuchando {seconds} s (camina, toca la pantalla, pulsa el botón)…")
    start = len(s.unsolicited)
    other = []
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            p = await asyncio.wait_for(s.v1.get(), 1.0)
        except asyncio.TimeoutError:
            continue
        if p[0] not in (y.OP_DEVICE_EVENT, y.OP_BUTTON, y.OP_PACKET_SIZE):
            other.append(p.hex())
            show(f"  ? {p.hex()}")
    return {"events": s.unsolicited[start:], "other_packets": other}


# --------------------------------------------------------------------------- M0 checklist


async def run_m0(args) -> None:
    client, s = await connect(args.address, "m0")
    R: dict = {"started": datetime.now().isoformat(timespec="seconds"), "tz": str(datetime.now().astimezone().tzinfo)}
    try:
        show("1/9 Información del dispositivo y GATT")
        R["device_info"] = await step_device_info(s)
        R["gatt"] = gatt_dump(s)
        show(f"  {R['device_info']}")
        await asyncio.sleep(2.0)  # the band needs time to settle after subscribing

        show("2/9 Nombre de teléfono + batería")
        s.log.step = "phone_name"
        p = await s.request_one(y.enc_phone_name(), timeout=3)
        R["phone_name"] = {"status": "ok" if p else "no_ack", "raw": p.hex() if p else None}
        s.log.step = "battery"
        p = await s.request_one(y.enc_battery())
        R["battery"] = {"status": "timeout"} if p is None else {"status": "ok", "raw": p.hex(), **y.dec_battery(p)}
        show(f"  batería: {R['battery']}")

        show("3/9 Fijar hora (local) → capacidades")
        R["settime_local"] = await do_settime(s, "local")
        show(f"  {R['settime_local'].get('capabilities', R['settime_local']['status'])}")

        if args.profile:
            age, h, w, g = args.profile
            s.log.step = "user_prefs"
            p = await s.request_one(y.enc_user_prefs(age=age, height_cm=h, weight_kg=w, gender=g), timeout=3)
            R["user_prefs"] = {"status": "ok" if p else "no_ack", "raw": p.hex() if p else None}

        show("4/9 Configuración de monitoreo")
        R["settings"] = await do_settings(s)

        show("5/9 Historial de actividad (días 0‑7)")
        R["activity"] = await do_history(s, "activity", list(range(8)), "local")

        show("6/9 Historial de FC: base de tiempo local vs UTC (días 0‑1), luego días 2‑7")
        R["hr_local"] = await do_history(s, "hr", [0, 1], "local")
        R["hr_utc"] = await do_history(s, "hr", [0, 1], "utc-of-local")
        R["hr_rest"] = await do_history(s, "hr", list(range(2, 8)), "local")

        show("7/9 Estrés, HRV, SpO₂, sueño, temperatura")
        R["stress"] = await do_history(s, "stress", [0], "local")
        R["hrv"] = await do_history(s, "hrv", list(range(7)), "local")
        for k in ("spo2", "sleep", "temp"):
            R[k] = await do_history(s, k, [], "local")

        show("8/9 FC puntual (0x69) y FC en vivo (0x1E) — no te muevas")
        R["spot_hr"] = await do_spot(s, "hr")
        R["live_hr"] = await do_live_hr(s, args.live_seconds)

        if args.find:
            s.log.step = "find"
            await s.send(y.enc_find_device())
            R["find"] = {"status": "sent (¿vibró?)"}

        show(f"9/9 Escuchando eventos {args.listen_seconds} s")
        R["listen"] = await do_listen(s, args.listen_seconds)
    finally:
        R["unsolicited"] = s.unsolicited
        try:
            await client.disconnect()
        except Exception:  # noqa: BLE001
            pass
        s.log.close()
        out_json = CAPTURES / f"{s.log.session}_summary.json"
        out_json.write_text(json.dumps(R, indent=2, ensure_ascii=False), encoding="utf-8")
        out_md = CAPTURES / f"{s.log.session}_report.md"
        out_md.write_text(render_report(R, s.log.path.name), encoding="utf-8")
        show(f"\nListo. Reporte: {out_md}\nResumen: {out_json}\nCaptura: {s.log.path}")


def _mark(ok: bool | None) -> str:
    return "✅" if ok else ("❌" if ok is False else "❓")


def render_report(R: dict, capture_name: str) -> str:
    def st(key, sub=None):
        v = R.get(key, {})
        if sub is not None:
            v = v.get(sub, {})
        return v.get("status") if isinstance(v, dict) else None

    def any_ok(key):
        v = R.get(key, {})
        return any(isinstance(x, dict) and x.get("status") == "ok" for x in v.values()) if v else None

    di = R.get("device_info", {})
    caps = R.get("settime_local", {}).get("capabilities", {})
    hl, hu = R.get("hr_local", {}).get("0", {}), R.get("hr_utc", {}).get("0", {})
    lines = [
        "# M0 — reporte de verificación Y25",
        "",
        f"- Fecha: {R.get('started')} · zona: {R.get('tz')} · captura: `{capture_name}`",
        f"- Firmware: `{di.get('firmware')}` · Hardware: `{di.get('hardware')}` · MTU: {di.get('mtu')}",
        f"- Servicio big data V2 presente: {_mark(di.get('big_data_service'))}",
        "",
        "| Comando | Resultado |",
        "|---|---|",
        f"| 0x03 batería | {_mark(st('battery') == 'ok')} {R.get('battery', {}).get('level', '')} % |",
        f"| 0x04 nombre de teléfono | {_mark(st('phone_name') == 'ok')} |",
        f"| 0x01 hora / capacidades | {_mark(st('settime_local') == 'ok')} |",
    ]
    for k, v in R.get("settings", {}).items():
        lines.append(f"| ajuste {k} | {_mark(v.get('status') == 'ok')} {v.get('value', '')} |")
    act0 = R.get("activity", {}).get("0", {})
    lines += [
        f"| 0x43 actividad | {_mark(any_ok('activity'))} hoy: {act0.get('steps_total')} pasos; ×10 kcal: {act0.get('new_calorie_protocol')} |",
        f"| 0x15 FC historial (local) | {_mark(hl.get('status') == 'ok')} {hl.get('samples')} muestras hoy |",
        f"| 0x15 FC historial (utc) | {_mark(hu.get('status') == 'ok')} {hu.get('samples')} muestras hoy |",
        f"| 0x37 estrés | {_mark(st('stress', '0') == 'ok')} |",
        f"| 0x39 HRV | {_mark(any_ok('hrv'))} |",
        f"| V2 0x2A SpO₂ | {_mark(st('spo2') == 'ok')} {st('spo2')} |",
        f"| V2 0x27 sueño | {_mark(st('sleep') == 'ok')} {st('sleep')} |",
        f"| V2 0x25 temperatura | {_mark(st('temp') == 'ok')} {st('temp')} |",
        f"| 0x69 FC puntual | {_mark(st('spot_hr') == 'ok')} {R.get('spot_hr', {}).get('last')} bpm |",
        f"| 0x1E FC en vivo | {_mark(st('live_hr') == 'ok')} {R.get('live_hr', {}).get('nonzero')} lecturas |",
        f"| 0x73 / 0x02 eventos | {len(R.get('unsolicited', []))} recibidos |",
        "",
        "## Capacidades declaradas (respuesta a 0x01)",
        "",
        "```json",
        json.dumps(caps, indent=2),
        "```",
        "",
        "## Pendiente de observar a mano",
        "",
        "- ¿La hora en la pantalla quedó correcta tras `settime --mode local`? (Si no, prueba `--mode utc`.)",
        "- ¿Vibró con `find`?",
        "- Base de tiempo de 0x15: compara `requested_ts` vs `timestamp` y cuál de local/utc devolvió datos de hoy.",
    ]
    return "\n".join(lines) + "\n"


# --------------------------------------------------------------------------- CLI


async def run_simple(args) -> None:
    if args.cmd == "scan":
        rows = await scan(args.timeout, args.all)
        if not rows:
            show("Nada encontrado." + ("" if args.all else " Prueba con --all."))
        for addr, name, rssi in rows:
            show(f"{addr}  RSSI {rssi:>4}  {name}")
        return

    client, s = await connect(args.address, args.cmd)
    try:
        await asyncio.sleep(1.0)
        if args.cmd == "gatt":
            result = {"device_info": await step_device_info(s), "gatt": gatt_dump(s)}
        elif args.cmd == "battery":
            p = await s.request_one(y.enc_battery())
            result = y.dec_battery(p) if p else "timeout"
        elif args.cmd == "settime":
            result = await do_settime(s, args.mode)
            show("Mira la hora en la pantalla de la pulsera y compárala.")
        elif args.cmd == "settings":
            result = await do_settings(s)
        elif args.cmd == "history":
            kinds = ["activity", "hr", "stress", "hrv", "spo2", "sleep", "temp"] if args.type == "all" else [args.type]
            result = {k: await do_history(s, k, args.days, args.tzmode) for k in kinds}
        elif args.cmd == "live-hr":
            result = await do_live_hr(s, args.seconds)
        elif args.cmd == "spot":
            result = await do_spot(s, args.kind)
        elif args.cmd == "find":
            await s.send(y.enc_find_device())
            await asyncio.sleep(2)
            result = "enviado: ¿vibró la pulsera?"
        elif args.cmd == "listen":
            result = await do_listen(s, args.seconds)
        elif args.cmd == "raw":
            data = bytes.fromhex(args.hex)
            s.log.step = "raw"
            if args.big:
                await s.send_big(y.make_big_packet(data[0], data[1:]))
            else:
                await s.send(y.make_packet(data[0], data[1:]))
            result = {"v1": [], "v2": []}
            end = time.monotonic() + args.wait
            while time.monotonic() < end:
                await asyncio.sleep(0.1)
                while not s.v1.empty():
                    result["v1"].append(s.v1.get_nowait().hex())
                while not s.v2.empty():
                    f = s.v2.get_nowait()
                    result["v2"].append({"kind": f.kind, "crc_ok": f.crc_ok, "payload": f.payload.hex()})
        else:
            raise SystemExit(f"comando desconocido {args.cmd}")
        show(json.dumps(result, indent=2, ensure_ascii=False, default=str))
    finally:
        try:
            await client.disconnect()
        except Exception:  # noqa: BLE001
            pass
        s.log.close()
        show(f"Captura: {s.log.path}")


def main() -> None:
    ap = argparse.ArgumentParser(description="Sonda BLE para la Yawell Y25 (M0 de NŌVA)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def add(name, **kw):
        p = sub.add_parser(name, **kw)
        p.add_argument("--address", help="dirección BLE (si no, se busca Y25_*)")
        return p

    p = sub.add_parser("scan")
    p.add_argument("--timeout", type=float, default=10.0)
    p.add_argument("--all", action="store_true", help="mostrar todos los dispositivos")

    p = add("m0", help="checklist completo de M0 + reporte")
    p.add_argument("--live-seconds", type=int, default=20)
    p.add_argument("--listen-seconds", type=int, default=20)
    p.add_argument("--find", action="store_true", help="probar 'buscar pulsera' (vibra)")
    p.add_argument("--profile", type=int, nargs=4, metavar=("EDAD", "ALTURA_CM", "PESO_KG", "SEXO"),
                   help="también enviar perfil 0x0A (sexo: 0 H, 1 M, 2 otro)")

    add("gatt")
    add("battery")
    add("settings")
    p = add("settime")
    p.add_argument("--mode", choices=["local", "utc"], default="local")
    p = add("history")
    p.add_argument("--type", choices=["activity", "hr", "stress", "hrv", "spo2", "sleep", "temp", "all"], default="all")
    p.add_argument("--days", type=int, nargs="+", default=[0])
    p.add_argument("--tzmode", choices=["local", "utc", "utc-of-local"], default="local")
    p = add("live-hr")
    p.add_argument("--seconds", type=int, default=30)
    p = add("spot")
    p.add_argument("--kind", choices=list(y.MEASURE_TYPES), default="hr")
    add("find")
    p = add("listen")
    p.add_argument("--seconds", type=int, default=60)
    p = add("raw")
    p.add_argument("hex", help="V1: opcode+payload; V2 (--big): kind+payload")
    p.add_argument("--big", action="store_true")
    p.add_argument("--wait", type=float, default=5.0)

    args = ap.parse_args()
    try:
        asyncio.run(run_m0(args) if args.cmd == "m0" else run_simple(args))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
