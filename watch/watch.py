#!/usr/bin/env python3
"""
HRV Processor — Smartwatch integration for the Dark-Pattern Interventions study.

Connects to a BLE heart-rate band, computes baseline + windowed HRV metrics,
detects stress levels, streams via LSL, and saves results to JSON.

Adapted from the original watch.py for the darkPatternWebsite-Interventions project.
Key differences from the original:
  - Distraction detection renamed to "stress_elevated" (sustained high stress)
  - Accepts --output-dir and --auto-calibrate CLI arguments
  - Prints [STATUS] JSON lines to stdout for parent-process communication
  - Handles SIGTERM / stdin close for clean shutdown
"""
import argparse
import asyncio
import json
import logging
import os
import signal
import sys
import threading
import time
from collections import deque
from datetime import datetime

# For Windows GUI thread handling
import platform
if platform.system() == 'Windows':
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    from asyncio.windows_events import ProactorEventLoop
    if sys.version_info >= (3, 8):
        asyncio.set_event_loop(ProactorEventLoop())

import numpy as np
from bleak import BleakClient, BleakScanner
from pylsl import StreamInfo, StreamOutlet

# ——— PARAMETERS ————————————————————————————————————————
BASELINE_DURATION = 60.0  # seconds
WINDOW_DURATION = 30.0  # seconds

HEART_RATE_UUID = "00002a37-0000-1000-8000-00805f9b34fb"
TARGET_DEVICE_NAME = "hBand"


def emit_status(status_type, data=None):
    """Print a [STATUS] JSON line to stdout for the parent Node.js process to parse."""
    payload = {"type": status_type, "timestamp": datetime.now().isoformat()}
    if data:
        payload["data"] = data
    line = f"[STATUS] {json.dumps(payload)}"
    print(line, flush=True)


# ——— MAIN PROCESSOR CLASS —————————————————————————————————
class HRVProcessor:
    """
    Connects to MAX-HEALTH-BAND, computes baseline + windowed HRV metrics,
    detects stress → stress_elevated (sustained high stress across windows),
    streams and saves JSON.
    """

    def __init__(self, output_dir="./watch"):
        self.output_dir = output_dir
        self.raw_dir = os.path.join(output_dir, "raw")
        self.metrics_dir = os.path.join(output_dir, "metrics")
        self.log_file = os.path.join(output_dir, "hrv_processor.log")
        self.watch_data_file = os.path.join(output_dir, "watch_data.json")
        self.baseline_file = os.path.join(output_dir, "baseline_calibration.json")

        # Create directories
        os.makedirs(output_dir, exist_ok=True)
        os.makedirs(self.raw_dir, exist_ok=True)
        os.makedirs(self.metrics_dir, exist_ok=True)

        # Configure logging
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
            handlers=[
                logging.StreamHandler(),
                logging.FileHandler(self.log_file),
            ],
        )
        self.logger = logging.getLogger("hrv_processor")

        # Data buffers
        self.heart_rate_values = deque()
        self.rr_intervals_values = deque()
        self.raw_hr_data = []

        # LSL stream: 4 channels (HR, SDNN, RMSSD, pNN50)
        self.stream_info = StreamInfo(
            "HRV_CognitiveLoad", "HRV", 4, 1, "float32", "hrvuid12345"
        )
        self.lsl_outlet = StreamOutlet(self.stream_info)

        # State
        self.session_start_time = None
        self.baseline_start_time = None
        self.current_window_start = None
        self.baseline_metrics = {}
        self.baseline_complete = False
        self.ble_client = None
        self._shutdown_requested = False

        # Stress tracking (renamed from distraction)
        self.stress_count = 0

        # JSON data tracking
        self.current_sequence = 0
        self.reset_json_file()

        # Try to load existing baseline
        self.load_baseline_from_file()

        # Monitoring control
        self.monitoring_mode = False
        self.monitoring_start_time = None
        self.data_points_collected = 0
        self.continuous_monitoring = True

    def reset_json_file(self):
        """Reset the JSON file with an empty structure for a new session"""
        data = {"entries": [], "current_sequence": 0}
        with open(self.watch_data_file, 'w') as f:
            json.dump(data, f, indent=2)
        self.logger.info(f"Reset watch data file at {self.watch_data_file}")

    def save_to_json(self, data_entry):
        """Save a new entry to the JSON file"""
        try:
            with open(self.watch_data_file, 'r') as f:
                file_data = json.load(f)

            self.current_sequence += 1
            data_entry["sequence_number"] = self.current_sequence

            file_data["entries"].append(data_entry)
            file_data["current_sequence"] = self.current_sequence

            with open(self.watch_data_file, 'w') as f:
                json.dump(file_data, f, indent=2)

            self.logger.info(f"Saved entry #{self.current_sequence} to watch data file")
            return True
        except Exception as e:
            self.logger.error(f"Error saving to watch data file: {e}")
            return False

    async def initialize_device(self):
        self.logger.info(f"Scanning for BLE devices matching '{TARGET_DEVICE_NAME}'...")
        emit_status("scanning")

        max_scan_attempts = 3
        target = None
        for attempt in range(1, max_scan_attempts + 1):
            try:
                self.logger.info(f"Scan attempt {attempt}/{max_scan_attempts}...")
                devices = await BleakScanner.discover()

                self.logger.info(f"Found {len(devices)} Bluetooth devices:")
                for i, d in enumerate(devices):
                    dev_name = d.name if d.name else "Unknown"
                    self.logger.info(f"  {i+1}. {dev_name} ({d.address})")

                for d in devices:
                    if d.name and TARGET_DEVICE_NAME.lower() in d.name.lower():
                        target = d
                        break

                if target is not None:
                    break

                if attempt < max_scan_attempts:
                    self.logger.info("Target device not found, retrying in 2 seconds...")
                    await asyncio.sleep(2)

            except Exception as e:
                self.logger.error(f"Error during BLE scan attempt {attempt}: {e}")
                if attempt < max_scan_attempts:
                    await asyncio.sleep(2)

        if target is None:
            self.logger.error(
                f"Device '{TARGET_DEVICE_NAME}' not found after {max_scan_attempts} attempts."
            )
            emit_status("device_not_found")
            return False

        self.logger.info(f"Found target device: {target.name} ({target.address})")
        emit_status("device_found", {"name": target.name, "address": target.address})

        try:
            max_connect_attempts = 2
            for attempt in range(1, max_connect_attempts + 1):
                try:
                    self.logger.info(f"Connection attempt {attempt}/{max_connect_attempts}...")
                    self.ble_client = BleakClient(target)
                    await self.ble_client.connect()

                    if not self.ble_client.is_connected:
                        if attempt < max_connect_attempts:
                            await asyncio.sleep(2)
                            continue
                        else:
                            emit_status("connection_failed")
                            return False

                    self.logger.info("Connected to device successfully.")
                    emit_status("connected")

                    await self.ble_client.start_notify(
                        HEART_RATE_UUID, self.hr_notification_handler
                    )
                    self.logger.info(f"Subscribed to HR notifications.")
                    return True

                except Exception as e:
                    self.logger.error(f"Connection attempt {attempt} failed: {e}")
                    if attempt < max_connect_attempts:
                        await asyncio.sleep(2)
                    else:
                        raise

            return False

        except Exception as e:
            self.logger.error(f"Error connecting to device: {e}")
            emit_status("connection_error", {"error": str(e)})
            if self.ble_client and self.ble_client.is_connected:
                try:
                    await self.ble_client.disconnect()
                except:
                    pass
            return False

    async def hr_notification_handler(self, sender, data):
        """Called on each incoming HR notification from the band."""
        decoded = self.decode_heart_rate(data.hex())
        heart_rate = decoded["Heart Rate (BPM)"]
        rr_intervals = decoded.get("RR Intervals (ms)", [])
        timestamp = time.time()

        if self.session_start_time is None:
            self.session_start_time = timestamp
            self.baseline_start_time = timestamp
            self.current_window_start = timestamp
            self.logger.info(f"Session start at {datetime.fromtimestamp(timestamp)}")

        # Buffer samples
        self.heart_rate_values.append((timestamp, heart_rate))
        for rr in rr_intervals:
            self.rr_intervals_values.append((timestamp, rr / 1000.0))
        self.raw_hr_data.append({
            "timestamp": timestamp,
            "heart_rate": heart_rate,
            "rr_intervals": rr_intervals,
        })

        # Baseline collection (calibration)
        if (
            not self.baseline_complete
            and timestamp - self.baseline_start_time >= BASELINE_DURATION
        ):
            self.compute_baseline_metrics()
            self.baseline_complete = True
            self.current_window_start = timestamp
            self.logger.info("Baseline calibration complete.")
            emit_status("baseline_complete", self.baseline_metrics)

        # Monitoring mode — process window
        elif (
            self.baseline_complete
            and self.monitoring_mode
            and timestamp - self.current_window_start >= WINDOW_DURATION
        ):
            self.process_window(self.current_window_start, timestamp)
            self.current_window_start = timestamp

    def decode_heart_rate(self, hex_string):
        """Decodes the Heart Rate Measurement characteristic (UUID 0x2A37)."""
        data = bytes.fromhex(hex_string)
        if len(data) < 2:
            return {"error": "Invalid data length"}

        flags = data[0]
        hr_format_uint16 = flags & 0x01
        rr_intervals_present = (flags >> 4) & 0x01

        index = 1
        if hr_format_uint16:
            heart_rate = int.from_bytes(data[index:index + 2], byteorder="little")
            index += 2
        else:
            heart_rate = data[index]
            index += 1

        rr_intervals = []
        while rr_intervals_present and index + 1 < len(data):
            rr_intervals.append(
                int.from_bytes(data[index:index + 2], byteorder="little")
            )
            index += 2

        return {"Heart Rate (BPM)": heart_rate, "RR Intervals (ms)": rr_intervals}

    def calculate_mean_hr(self, window):
        now = time.time()
        vals = [hr for t, hr in self.heart_rate_values if now - t <= window]
        return float(np.mean(vals)) if vals else None

    def compute_sdnn_window(self, window):
        now = time.time()
        vals = [rr for t, rr in self.rr_intervals_values if now - t <= window]
        return float(np.std(vals) * 1000) if len(vals) > 1 else None

    def compute_rmssd_window(self, window):
        now = time.time()
        vals = [rr for t, rr in self.rr_intervals_values if now - t <= window]
        if len(vals) < 2:
            return None
        return float(np.sqrt(np.mean(np.diff(vals) ** 2)) * 1000)

    def compute_pnn_window(self, window, thresh=50):
        now = time.time()
        vals = [rr for t, rr in self.rr_intervals_values if now - t <= window]
        if len(vals) < 2:
            return None
        diffs = np.abs(np.diff(vals)) * 1000
        return float(100 * np.sum(diffs > thresh) / len(diffs))

    def compute_baseline_metrics(self):
        """Compute and LSL-stream the baseline HRV metrics."""
        self.logger.info("Computing baseline metrics...")
        baseline_hr = self.calculate_mean_hr(BASELINE_DURATION)
        baseline_sdnn = self.compute_sdnn_window(BASELINE_DURATION)
        baseline_rmssd = self.compute_rmssd_window(BASELINE_DURATION)
        baseline_pnn50 = self.compute_pnn_window(BASELINE_DURATION, 50)

        self.baseline_metrics = {
            "hr": baseline_hr if baseline_hr is not None else 0,
            "sdnn": baseline_sdnn if baseline_sdnn is not None else 0,
            "rmssd": baseline_rmssd if baseline_rmssd is not None else 0,
            "pnn50": baseline_pnn50 if baseline_pnn50 is not None else 0,
        }
        b = self.baseline_metrics
        self.logger.info(
            f"Baseline metrics: HR={b['hr']:.1f}, "
            f"SDNN={b['sdnn']:.1f}, RMSSD={b['rmssd']:.1f}, "
            f"pNN50={b['pnn50']:.1f}%"
        )

        self.lsl_outlet.push_sample([b["hr"], b["sdnn"], b["rmssd"], b["pnn50"]])
        self.save_baseline_to_file()

    def save_baseline_to_file(self):
        """Save baseline metrics to a persistent file"""
        baseline_data = {
            "timestamp": datetime.now().isoformat(),
            "baseline_metrics": self.baseline_metrics,
            "baseline_duration": BASELINE_DURATION,
            "window_duration": WINDOW_DURATION,
        }
        try:
            with open(self.baseline_file, 'w') as f:
                json.dump(baseline_data, f, indent=2)
            self.logger.info(f"Baseline calibration saved to {self.baseline_file}")
            return True
        except Exception as e:
            self.logger.error(f"Error saving baseline to file: {e}")
            return False

    def load_baseline_from_file(self):
        """Load baseline metrics from persistent file if it exists"""
        if os.path.exists(self.baseline_file):
            try:
                with open(self.baseline_file, 'r') as f:
                    baseline_data = json.load(f)

                self.baseline_metrics = baseline_data.get("baseline_metrics", {})

                required_keys = ["hr", "sdnn", "rmssd", "pnn50"]
                if all(key in self.baseline_metrics for key in required_keys):
                    self.baseline_complete = True
                    self.logger.info("Loaded existing baseline calibration from file")
                    b = self.baseline_metrics
                    self.logger.info(
                        f"Loaded baseline: HR={b['hr']:.1f}, "
                        f"SDNN={b['sdnn']:.1f}, RMSSD={b['rmssd']:.1f}, "
                        f"pNN50={b['pnn50']:.1f}%"
                    )
                    return True
                else:
                    self.logger.warning("Incomplete baseline data, will recalibrate")

            except Exception as e:
                self.logger.error(f"Error loading baseline from file: {e}")

        self.logger.info("No valid baseline calibration found, will need to calibrate")
        return False

    def save_baseline_to_json(self):
        """Save the baseline metrics to the JSON file"""
        timestamp_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        baseline_entry = {
            "timestamp": timestamp_str,
            "watch_data": {
                "is_baseline": True,
                "baseline_metrics": self.baseline_metrics,
                "interpretation": "Baseline measurements established as reference point for stress detection",
                "feedback": "Baseline calibration complete. Reference HRV metrics set.",
            },
        }
        self.save_to_json(baseline_entry)
        self.logger.info("Saved baseline metrics to watch data file")

    def start_monitoring(self):
        """Start the monitoring phase to collect data continuously"""
        if not self.baseline_complete:
            self.logger.warning("Cannot start monitoring without baseline calibration")
            return False

        self.monitoring_mode = True
        self.monitoring_start_time = time.time()
        self.data_points_collected = 0
        self.current_window_start = time.time()
        self.logger.info("Started monitoring phase - collecting data continuously")
        emit_status("monitoring_started")
        return True

    def calculate_stress_score(self, changes):
        """
        Calculate a weighted stress score based on multiple HRV metrics.
        Returns a score between 0.0 (no stress) and 1.0 (maximum stress).

        Weights: HR (30%), SDNN (25%), RMSSD (25%), pNN50 (20%)
        """
        score = (
            min(1.0, max(0, changes["hr"] / 15)) * 0.3
            + min(1.0, max(0, -changes["sdnn"] / 20)) * 0.25
            + min(1.0, max(0, -changes["rmssd"] / 20)) * 0.25
            + min(1.0, max(0, -changes["pnn50"] / 25)) * 0.2
        )
        return score

    def evaluate_stress_elevated(self, stress_level, changes):
        """
        Detects sustained elevated stress with weighted accumulation
        and gradual recovery. Takes into account stress severity.

        "Stress elevated" = sustained high stress across multiple windows,
        indicating the participant may be affected by dark patterns.
        """
        if stress_level == "High":
            self.stress_count += 1.5
        elif stress_level == "Mild":
            self.stress_count += 0.7
        else:
            self.stress_count = max(0, self.stress_count - 0.5)

        threshold = 4.0

        hr_volatility = abs(changes["hr"])
        if hr_volatility > 20:
            threshold -= 1.0

        return self.stress_count >= threshold

    def process_window(self, start_time, end_time):
        """Compute windowed HRV, detect stress, stream & save."""
        window_duration = end_time - start_time

        current_hr = self.calculate_mean_hr(window_duration) or 0
        current_sdnn = self.compute_sdnn_window(window_duration) or 0
        current_rmssd = self.compute_rmssd_window(window_duration) or 0
        current_pnn50 = self.compute_pnn_window(window_duration, 50) or 0

        # Percent changes vs baseline
        changes = {}
        for k, cur in (
            ("hr", current_hr),
            ("sdnn", current_sdnn),
            ("rmssd", current_rmssd),
            ("pnn50", current_pnn50),
        ):
            base = self.baseline_metrics.get(k, 1)
            changes[k] = 100 * (cur - base) / base if base else 0

        stress_score = self.calculate_stress_score(changes)
        level = (
            "High" if stress_score > 0.7
            else ("Mild" if stress_score > 0.4 else "Not Stressed")
        )

        # Evaluate sustained stress (renamed from distraction)
        stress_elevated = self.evaluate_stress_elevated(level, changes)

        self.logger.info(
            f"Window @{end_time - self.session_start_time:.1f}s -> stress={level} "
            f"(score={stress_score:.2f}, streak={self.stress_count:.1f})"
            + (" !!! STRESS ELEVATED !!!" if stress_elevated else "")
        )

        # Stream current HRV via LSL
        self.lsl_outlet.push_sample([
            current_hr or 0,
            current_sdnn or 0,
            current_rmssd or 0,
            current_pnn50 or 0,
        ])

        # Save metrics file
        rec = {
            "timestamp": end_time,
            "elapsed": end_time - self.session_start_time,
            "duration": window_duration,
            "current": {
                "hr": current_hr,
                "sdnn": current_sdnn,
                "rmssd": current_rmssd,
                "pnn50": current_pnn50,
            },
            "changes": changes,
            "stress_score": stress_score,
            "stress": level,
            "streak": self.stress_count,
            "stress_elevated": stress_elevated,
        }
        fn = os.path.join(
            self.metrics_dir, f"metrics_{datetime.now():%Y%m%d_%H%M%S}.json"
        )
        with open(fn, "w") as f:
            json.dump(rec, f, indent=2)

        # Save to watch_data.json
        timestamp_str = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        watch_data_entry = {
            "timestamp": timestamp_str,
            "watch_data": {
                "is_baseline": False,
                "current_metrics": {
                    "hr": current_hr,
                    "sdnn": current_sdnn,
                    "rmssd": current_rmssd,
                    "pnn50": current_pnn50,
                },
                "changes_from_baseline": changes,
                "stress_score": stress_score,
                "stress_level": level,
                "stress_elevated": stress_elevated,
                "interpretation": self.get_stress_interpretation(level, stress_score, stress_elevated),
                "feedback": self.get_user_feedback(level, stress_score, stress_elevated),
            },
        }
        self.save_to_json(watch_data_entry)

        # Emit status for parent process
        emit_status("window_processed", {
            "stress_level": level,
            "stress_score": round(stress_score, 4),
            "stress_elevated": stress_elevated,
            "hr": round(current_hr, 2),
            "sequence": self.current_sequence,
        })

    def get_stress_interpretation(self, level, score, stress_elevated):
        """Generate an interpretation based on stress level."""
        if level == "High":
            if stress_elevated:
                return "High stress detected with sustained elevation. HRV metrics show significant deviation from baseline."
            return "High stress detected. HRV metrics show significant deviation from baseline."
        elif level == "Mild":
            return "Mild stress detected. HRV metrics show moderate deviation from baseline."
        else:
            return "Normal stress levels. HRV metrics are close to baseline."

    def get_user_feedback(self, level, score, stress_elevated):
        """Generate user feedback based on stress level."""
        if stress_elevated:
            return "Sustained elevated stress detected. Consider taking a moment to review decisions carefully."
        elif level == "High":
            return "High stress detected. Take your time with decisions."
        elif level == "Mild":
            return "Be mindful of increasing stress levels."
        else:
            return "Current stress levels are within normal range."

    async def start(self):
        return await self.initialize_device()

    async def stop(self):
        self.logger.info("Stopping…")
        self._shutdown_requested = True
        self.monitoring_mode = False
        if self.ble_client and self.ble_client.is_connected:
            try:
                await self.ble_client.stop_notify(HEART_RATE_UUID)
                await self.ble_client.disconnect()
            except Exception as e:
                self.logger.error(f"Error during disconnect: {e}")
            self.logger.info("Disconnected.")
        emit_status("stopped")


# ——— ENTRY POINT —————————————————————————————————————————
async def main():
    parser = argparse.ArgumentParser(description="HRV Processor for Dark Pattern Study")
    parser.add_argument(
        "--output-dir",
        default="./watch",
        help="Directory to store watch data files (default: ./watch)",
    )
    parser.add_argument(
        "--auto-calibrate",
        action="store_true",
        help="Skip the manual 'Press Enter' prompt and start calibration automatically",
    )
    args = parser.parse_args()

    proc = HRVProcessor(output_dir=args.output_dir)

    # Handle SIGTERM for clean shutdown
    def handle_sigterm(*_):
        proc._shutdown_requested = True
        proc.monitoring_mode = False

    signal.signal(signal.SIGTERM, handle_sigterm)
    if platform.system() != 'Windows':
        signal.signal(signal.SIGINT, handle_sigterm)

    if not await proc.start():
        emit_status("start_failed")
        print("Failed to connect to the watch. Make sure your device is turned on and in range.")
        sys.exit(1)

    proc.logger.info("Watch connected successfully.")
    emit_status("device_ready", {"baseline_complete": proc.baseline_complete})

    # Calibration
    if proc.baseline_complete:
        print("\nExisting calibration found!")
        b = proc.baseline_metrics
        print(f"Baseline: HR={b['hr']:.1f}, SDNN={b['sdnn']:.1f}, RMSSD={b['rmssd']:.1f}, pNN50={b['pnn50']:.1f}%")
        proc.save_baseline_to_json()
    else:
        print("\nCalibration Phase:")
        print("This will establish a baseline for your heart rate metrics.")
        print(f"It will take about {int(BASELINE_DURATION)} seconds. Please remain still and relaxed.")

        if args.auto_calibrate:
            print("Auto-calibrate mode: starting immediately...")
        else:
            print("Press Enter to start calibration: ", end="", flush=True)
            input()

        emit_status("calibrating")
        proc.logger.info("Starting baseline calibration...")
        calibration_start = time.time()
        while not proc.baseline_complete and not proc._shutdown_requested:
            if time.time() - calibration_start > 120:
                print("Calibration timeout — please try again.")
                emit_status("calibration_timeout")
                await proc.stop()
                sys.exit(1)
            await asyncio.sleep(1)

            progress = min(100, int((time.time() - calibration_start) / BASELINE_DURATION * 100))
            if progress % 10 == 0:
                emit_status("calibration_progress", {"percent": progress})

        if proc._shutdown_requested:
            await proc.stop()
            sys.exit(0)

        proc.save_baseline_to_json()
        print("\nCalibration complete!")

    # Monitoring phase
    print("\nMonitoring Phase:")
    print("Collecting data continuously. Continue with normal activities.")
    proc.start_monitoring()

    while proc.monitoring_mode and not proc._shutdown_requested:
        await asyncio.sleep(1)

    print("\nMonitoring stopped.")
    emit_status("session_complete")
    await proc.stop()


if __name__ == "__main__":
    asyncio.run(main())
