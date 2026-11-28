"""Turn an M0 capture (captures/*_m0.jsonl) into protocol test fixtures.

    python export_fixtures.py captures/20261127-010941_m0.jsonl ../../src/protocol/fixtures/y25/m0.json

Keeps, per step, the request sent and the packets/frames received, as hex. The output
contains real readings from the band, so only export captures you are fine committing.
"""

import json
import sys
from collections import OrderedDict

STEPS = {
    # step name in capture -> fixture key
    "battery": "battery",
    "settime_local": "set_time",
    "setting_hr_log": "hr_log_setting",
    "setting_spo2_auto": "spo2_setting",
    "setting_stress_auto": "stress_setting",
    "setting_hrv_auto": "hrv_setting",
    "setting_temp_auto": "temp_setting",
    "setting_goals": "goals",
    "activity_d1": "activity_day1",
    "activity_d2": "activity_empty",
    "hr_d0_local": "hr_day0",
    "hr_d1_local": "hr_day1",
    "hr_d2_local": "hr_empty",
    "stress_d0": "stress_day0",
    "hrv_d1": "hrv_day1",
    "big_sleep": "big_sleep",
    "big_spo2": "big_spo2",
    "big_temp": "big_temperature",
    "live_hr_0x1e": "realtime_hr_legacy_unsupported",
}


def main(src: str, dst: str) -> None:
    out: "OrderedDict[str, dict]" = OrderedDict()
    meta = {"source": src.replace("\\", "/").split("/")[-1], "device": "Y25_462E", "firmware": None}
    for line in open(src, encoding="utf-8"):
        r = json.loads(line)
        if r["step"] == "device_info":
            continue
        key = STEPS.get(r["step"])
        if not key:
            continue
        e = out.setdefault(key, {"request": None, "v1": [], "v2": []})
        if r["dir"] == "tx" and e["request"] is None:
            e["request"] = r["hex"]
        elif r["dir"] == "rx" and r["channel"] == "v1":
            e["v1"].append(r["hex"])
        elif r["dir"] == "rx" and r["channel"] == "v2-frame":
            e["v2"].append(r["hex"])
    summary = src.replace(".jsonl", "_summary.json")
    try:
        meta["firmware"] = json.load(open(summary, encoding="utf-8"))["device_info"]["firmware"]
    except Exception:  # noqa: BLE001
        pass
    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "exchanges": out}, f, indent=2)
        f.write("\n")
    print(f"{len(out)} exchanges -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
