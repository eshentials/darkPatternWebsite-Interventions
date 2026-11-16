#!/usr/bin/env python3
"""
Heart-rate band recorder (hBand / any band with the standard BLE Heart Rate
Service) for the Dark-Pattern Interventions study.

Started by the session runner for the whole session, like eyetracker.py. It
records every notification from the band — heart rate and, when the band
sends them, beat-to-beat RR intervals — with a Unix-epoch timestamp from this
computer's clock, so it lines up with the browsers' and the eye tracker's logs.

Heart rate is a RECORDED MEASURE ONLY. It is recorded identically in both arms
and is never used to trigger interventions (see study/DESIGN.md).

Output
  heartrate/raw/<participant>_<start>.csv
    epoch_ms, hr_bpm, rr_ms, sensor_contact, energy_kj, marker
    One row per RR interval (several per notification), or one row with an
    empty rr_ms when the band sends heart rate only. Marker rows carry only
    epoch_ms and marker.

Stdout: [STATUS] {json} lines for the runner (device_found, connected,
hr_sample every 5 s, disconnected, marker, ...).
Stdin:  {"type": "mark", "label": "..."} or {"type": "stop"}

Requires: pip install bleak  (pylsl optional: also streams to LSL if installed)
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import json
import os
import re
import sys
import threading
import time
from datetime import datetime

HEART_RATE_MEASUREMENT_UUID = "00002a37-0000-1000-8000-00805f9b34fb"
HEART_RATE_SERVICE_UUID = "0000180d-0000-1000-8000-00805f9b34fb"
DEFAULT_DEVICE_NAME = "hBand"
STATUS_EVERY_S = 5.0


def emit_status(status_type: str, data: dict | None = None) -> None:
    payload = {"type": status_type, "timestamp": datetime.now().isoformat()}
    if data is not None:
        payload["data"] = data
    print(f"[STATUS] {json.dumps(payload)}", flush=True)


def parse_heart_rate_measurement(data: bytes) -> dict:
    """
    Decodes the Bluetooth SIG Heart Rate Measurement characteristic (0x2A37).

    Flags byte:
      bit 0     HR value format: 0 = uint8, 1 = uint16
      bits 1-2  sensor contact: 0/1 = not supported, 2 = not detected, 3 = detected
      bit 3     energy expended present (uint16, kJ)
      bit 4     RR intervals present (uint16 each, units of 1/1024 s)
    """
    if not data:
        raise ValueError("empty heart-rate packet")
    flags = data[0]
    index = 1
    if flags & 0x01:
        hr = int.from_bytes(data[index:index + 2], "little")
        index += 2
    else:
        hr = data[index]
        index += 1

    contact_bits = (flags >> 1) & 0x03
    sensor_contact = {2: False, 3: True}.get(contact_bits)  # None = not supported

    energy = None
    if flags & 0x08:
        energy = int.from_bytes(data[index:index + 2], "little")
        index += 2

    rr_ms = []
    if flags & 0x10:
        while index + 1 < len(data):
            raw = int.from_bytes(data[index:index + 2], "little")
            rr_ms.append(round(raw * 1000.0 / 1024.0, 1))
            index += 2

    return {"hr_bpm": hr, "rr_ms": rr_ms, "sensor_contact": sensor_contact, "energy_kj": energy}


class HeartRateRecorder:
    def __init__(self, output_dir: str, participant: str | None, device_name: str, device_address: str | None):
        self.output_dir = output_dir
        self.participant = participant or "unknown"
        self.device_name = device_name
        self.device_address = device_address
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._last_status = 0.0
        self._last_hr = None
        self._samples = 0

        raw_dir = os.path.join(output_dir, "raw")
        os.makedirs(raw_dir, exist_ok=True)
        safe_pid = re.sub(r"[^A-Za-z0-9_-]", "", self.participant) or "unknown"
        self.raw_path = os.path.join(raw_dir, f"{safe_pid}_{int(time.time())}.csv")
        self._file = open(self.raw_path, "w", newline="")
        self._writer = csv.writer(self._file)
        self._writer.writerow(["epoch_ms", "hr_bpm", "rr_ms", "sensor_contact", "energy_kj", "marker"])

        self._lsl = None
        try:
            from pylsl import StreamInfo, StreamOutlet  # optional
            info = StreamInfo("HeartRate_hBand", "HR", 2, 0, "float32", f"hr_{safe_pid}")
            self._lsl = StreamOutlet(info)
        except Exception:
            self._lsl = None

    # ── recording ──────────────────────────────────────────────────────────
    def write_rows(self, rows: list[list]) -> None:
        with self._lock:
            self._writer.writerows(rows)

    def mark(self, label: str) -> float:
        epoch_ms = round(time.time() * 1000, 1)
        with self._lock:
            self._writer.writerow([epoch_ms, "", "", "", "", label])
            self._file.flush()
        return epoch_ms

    def on_notification(self, _sender, data: bytearray) -> None:
        epoch_ms = round(time.time() * 1000, 1)
        try:
            m = parse_heart_rate_measurement(bytes(data))
        except Exception as err:  # malformed packet — keep recording
            emit_status("parse_error", {"error": str(err)})
            return
        contact = "" if m["sensor_contact"] is None else int(m["sensor_contact"])
        energy = "" if m["energy_kj"] is None else m["energy_kj"]
        if m["rr_ms"]:
            rows = [[epoch_ms, m["hr_bpm"], rr, contact, energy, ""] for rr in m["rr_ms"]]
        else:
            rows = [[epoch_ms, m["hr_bpm"], "", contact, energy, ""]]
        self.write_rows(rows)
        self._samples += 1
        self._last_hr = m["hr_bpm"]
        if self._lsl is not None:
            for rr in (m["rr_ms"] or [float("nan")]):
                self._lsl.push_sample([float(m["hr_bpm"]), float(rr)])

        now = time.time()
        if now - self._last_status >= STATUS_EVERY_S:
            self._last_status = now
            with self._lock:
                self._file.flush()
            emit_status("hr_sample", {
                "epoch_ms": epoch_ms,
                "hr_bpm": m["hr_bpm"],
                "rr_count": len(m["rr_ms"]),
                "sensor_contact": m["sensor_contact"],
                "notifications": self._samples,
            })

    # ── BLE ────────────────────────────────────────────────────────────────
    async def find_device(self):
        from bleak import BleakScanner
        if self.device_address:
            device = await BleakScanner.find_device_by_address(self.device_address, timeout=10.0)
            if device:
                return device
        emit_status("scanning", {"name": self.device_name})
        for _ in range(3):
            devices = await BleakScanner.discover(timeout=6.0)
            for d in devices:
                if d.name and self.device_name.lower() in d.name.lower():
                    return d
            # Fall back to any device advertising the Heart Rate Service.
            for d in devices:
                uuids = [u.lower() for u in (getattr(d, "metadata", {}) or {}).get("uuids", [])]
                if HEART_RATE_SERVICE_UUID in uuids:
                    return d
        return None

    async def run(self) -> None:
        from bleak import BleakClient
        while not self._stop.is_set():
            device = await self.find_device()
            if device is None:
                emit_status("device_not_found", {"name": self.device_name})
                await asyncio.sleep(3)
                continue
            emit_status("device_found", {"name": device.name, "address": device.address})
            disconnected = asyncio.Event()
            try:
                async with BleakClient(device, disconnected_callback=lambda _c: disconnected.set()) as client:
                    await client.start_notify(HEART_RATE_MEASUREMENT_UUID, self.on_notification)
                    emit_status("connected", {"name": device.name, "address": device.address,
                                              "raw_file": self.raw_path})
                    while not self._stop.is_set() and not disconnected.is_set():
                        await asyncio.sleep(0.5)
                    if client.is_connected:
                        try:
                            await client.stop_notify(HEART_RATE_MEASUREMENT_UUID)
                        except Exception:
                            pass
            except Exception as err:
                emit_status("connection_error", {"error": str(err)})
            if not self._stop.is_set():
                self.mark("hr_disconnected")
                emit_status("disconnected", {"reconnecting": True})
                await asyncio.sleep(2)

    def stop(self) -> None:
        self._stop.set()

    def close(self) -> None:
        with self._lock:
            self._file.flush()
            self._file.close()


def stdin_listener(recorder: HeartRateRecorder) -> None:
    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                cmd = json.loads(line)
            except json.JSONDecodeError:
                continue
            if cmd.get("type") == "mark":
                epoch_ms = recorder.mark(str(cmd.get("label", "")))
                emit_status("marker", {"label": cmd.get("label"), "epoch_ms": epoch_ms})
            elif cmd.get("type") == "stop":
                break
    finally:
        recorder.stop()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output-dir", default=os.path.join(os.path.dirname(__file__)))
    parser.add_argument("--participant", default=None)
    parser.add_argument("--device-name", default=os.environ.get("HR_DEVICE_NAME", DEFAULT_DEVICE_NAME),
                        help="Bluetooth name to look for (default: hBand)")
    parser.add_argument("--device-address", default=os.environ.get("HR_DEVICE_ADDRESS"),
                        help="Exact BLE address / UUID, if several bands are nearby")
    args = parser.parse_args()

    try:
        import bleak  # noqa: F401
    except ImportError:
        emit_status("start_failed", {"error": "Python package 'bleak' is not installed (pip install bleak)"})
        sys.exit(1)

    recorder = HeartRateRecorder(args.output_dir, args.participant, args.device_name, args.device_address)
    emit_status("recorder_ready", {"raw_file": recorder.raw_path})
    threading.Thread(target=stdin_listener, args=(recorder,), daemon=True).start()

    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    try:
        asyncio.run(recorder.run())
    except KeyboardInterrupt:
        pass
    finally:
        recorder.close()
        emit_status("stopped")


if __name__ == "__main__":
    main()
