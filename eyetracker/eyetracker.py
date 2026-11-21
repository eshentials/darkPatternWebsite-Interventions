#!/usr/bin/env python3
"""
Eye Tracker Processor — Gazepoint GP3 integration for the Dark-Pattern Interventions study.

Connects to Gazepoint Control via the OpenGaze API (TCP 4242),
collects gaze + pupilometry data, computes cognitive load scores,
streams via LSL, detects AOI hits, and saves results to JSON.

Architecture (mirrors watch.py):
  - Connects to Gazepoint Control (must already be running + calibrated)
  - Collects baseline pupil diameter (shared calibration window with watch)
  - Processes 5-second sliding windows of gaze/pupil data
  - Computes cognitive load score from pupil dilation + fixation patterns
  - Prints [STATUS] JSON lines to stdout for parent Node.js process
  - Saves structured data to eye_data.json
  - Appends every fixation/pupil sample, with a Unix-epoch timestamp, to
    raw/<participant>_<start>.csv for offline AOI analysis (joined with the
    sites' aoi_snapshot events by epoch_ms)
"""
import argparse
import csv
import json
import logging
import os
import platform
import signal
import socket
import sys
import threading
import time
import re
from collections import deque
from datetime import datetime

import numpy as np

try:  # LSL is optional: recording to disk must not depend on it
    from pylsl import StreamInfo, StreamOutlet
except ImportError:
    class StreamInfo:  # noqa: D401 — minimal stand-ins
        def __init__(self, *args, **kwargs):
            pass

    class StreamOutlet:
        def __init__(self, *args, **kwargs):
            pass

        def push_sample(self, *args, **kwargs):
            pass

# ——— PARAMETERS ————————————————————————————————————————
# Gazepoint Control's OpenGaze server. Keep it on the SAME computer as the
# browsers and the session runner so every log shares one clock.
GAZEPOINT_HOST = os.environ.get("GAZEPOINT_HOST", "127.0.0.1")
GAZEPOINT_PORT = int(os.environ.get("GAZEPOINT_PORT", "4242"))
BASELINE_DURATION = 30.0   # seconds — pupil baseline collection
WINDOW_DURATION = 5.0      # seconds — length of each cognitive-load window
WINDOW_STEP = 1.0          # seconds — a new (overlapping) window every second, so the
                           # load signal updates every 1 s instead of every 5 s
SAMPLE_RATE_HZ = 60.0      # standard GP3
MIN_VALID_FRACTION = 0.5   # a window with fewer valid pupil samples than this is
                           # "invalid": it gets no load score (never "low")
LIVE_INTERVAL = 0.25       # seconds between writes of eye_live.json (raw gaze for the shop)
LIVE_HISTORY = 2.0         # seconds of samples kept in eye_live.json
SACCADE_MIN_JUMP = 0.01    # fixation-point jump (fraction of screen) counted as a saccade
RECV_BUFFER_SIZE = 4096

# Screen luminance (audit D7): pupil size reacts far more to light than to load,
# so the screen is sampled and its luminance logged next to the pupil. Needs
# Pillow (ImageGrab, Windows/macOS). Analysis regresses pupil on luminance per
# participant (build_exposures.py).
LUMINANCE_INTERVAL = 0.25  # seconds between screen samples
LUMINANCE_THUMB = (96, 54) # whole-screen luminance from a small thumbnail
FOVEA_HALF_WIDTH = 0.04    # half-width of the gaze patch, fraction of screen width
                           # (~2° of visual angle on a 24-inch screen at 60 cm)

# Cognitive load weights
WEIGHT_PUPIL = 0.60    # pupil dilation change from baseline
WEIGHT_FIXATION = 0.25 # fixation duration increase
WEIGHT_BLINK = 0.15    # blink rate changes


def emit_status(status_type, data=None):
    """Print a [STATUS] JSON line to stdout for the parent Node.js process to parse."""
    payload = {"type": status_type, "timestamp": datetime.now().isoformat()}
    if data:
        payload["data"] = data
    line = f"[STATUS] {json.dumps(payload)}"
    print(line, flush=True)


def srgb_to_luminance(rgb):
    """Mean relative luminance (0–1, CIE Y) of an RGB uint8 array (…, 3)."""
    c = rgb.astype(np.float32) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return float((lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).mean())


class LuminanceSampler(threading.Thread):
    """Samples the screen every LUMINANCE_INTERVAL s and writes
    raw/<pid>_<t>_luminance.csv: epoch_ms, screen_lum, fovea_lum, gaze_x, gaze_y.
    fovea_lum is the luminance of a ~2° patch around the latest valid gaze."""

    def __init__(self, processor, path):
        super().__init__(daemon=True)
        self.processor = processor
        self.path = path
        self.stop_event = threading.Event()
        from PIL import ImageGrab  # noqa: F401  (fails here if Pillow is missing)
        self._grab = ImageGrab.grab

    def latest_gaze(self):
        for _, x, y, valid, _ in reversed(list(self.processor.live_samples)):
            if valid and x is not None and y is not None:
                return x, y
        return None, None

    def run(self):
        with open(self.path, "w", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["epoch_ms", "screen_lum", "fovea_lum", "gaze_x", "gaze_y"])
            n = 0
            while not self.stop_event.is_set():
                t0 = time.time()
                try:
                    img = self._grab()
                    epoch_ms = round(time.time() * 1000, 1)
                    screen = srgb_to_luminance(np.asarray(img.convert("RGB").resize(LUMINANCE_THUMB)))
                    gx, gy = self.latest_gaze()
                    fovea = ""
                    if gx is not None and 0 <= gx <= 1 and 0 <= gy <= 1:
                        w, h = img.size
                        half = int(FOVEA_HALF_WIDTH * w)
                        cx, cy = int(gx * w), int(gy * h)
                        box = (max(cx - half, 0), max(cy - half, 0), min(cx + half, w), min(cy + half, h))
                        if box[2] > box[0] and box[3] > box[1]:
                            patch = img.crop(box).convert("RGB").resize((16, 16))
                            fovea = round(srgb_to_luminance(np.asarray(patch)), 5)
                    writer.writerow([epoch_ms, round(screen, 5), fovea,
                                     "" if gx is None else round(gx, 4), "" if gy is None else round(gy, 4)])
                    n += 1
                    if n % 20 == 0:
                        f.flush()
                except Exception as e:  # keep the tracker running whatever happens here
                    self.processor.logger.warning(f"Luminance sample failed: {e}")
                    time.sleep(1.0)
                self.stop_event.wait(max(0.0, LUMINANCE_INTERVAL - (time.time() - t0)))


# ——— GAZEPOINT OPENGAZEAPI CONNECTION —————————————————————
class GazepointConnection:
    """
    Manages the TCP socket connection to Gazepoint Control.
    Sends XML commands, receives REC data packets.
    """

    def __init__(self, host=GAZEPOINT_HOST, port=GAZEPOINT_PORT):
        self.host = host
        self.port = port
        self.sock = None
        self.connected = False
        self._buffer = ""
        # Latest <ACK ID="CALIBRATE_RESULT_SUMMARY" …/> from Gazepoint Control
        self.calibration_summary = None

    def connect(self):
        """Establish TCP connection to Gazepoint Control."""
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.settimeout(5.0)
            self.sock.connect((self.host, self.port))
            self.sock.settimeout(0.1)  # non-blocking reads
            self.connected = True
            return True
        except Exception as e:
            self.connected = False
            raise ConnectionError(f"Cannot connect to Gazepoint Control at {self.host}:{self.port}: {e}")

    def send_command(self, cmd):
        """Send an XML command to Gazepoint Control."""
        if not self.connected:
            return
        try:
            self.sock.sendall((cmd + "\r\n").encode("utf-8"))
        except Exception as e:
            raise ConnectionError(f"Failed to send command: {e}")

    def enable_data_streams(self):
        """Enable the data streams we need from Gazepoint Control."""
        commands = [
            '<SET ID="ENABLE_SEND_POG_FIX" STATE="1" />',     # Fixation point of gaze
            '<SET ID="ENABLE_SEND_PUPIL_LEFT" STATE="1" />',   # Left pupil data
            '<SET ID="ENABLE_SEND_PUPIL_RIGHT" STATE="1" />',  # Right pupil data
            '<SET ID="ENABLE_SEND_PUPILMM" STATE="1" />',      # Pupil diameter in mm
            '<SET ID="ENABLE_SEND_TIME" STATE="1" />',         # Timestamp (s since tracking start)
            '<SET ID="ENABLE_SEND_COUNTER" STATE="1" />',      # Sample counter (detects dropped samples)
            '<SET ID="ENABLE_SEND_BLINK" STATE="1" />',        # Blink detection
            '<SET ID="ENABLE_SEND_DATA" STATE="1" />',         # Start data streaming
        ]
        for cmd in commands:
            self.send_command(cmd)
            time.sleep(0.05)  # small delay between commands

    def disable_data_streams(self):
        """Stop data streaming."""
        try:
            self.send_command('<SET ID="ENABLE_SEND_DATA" STATE="0" />')
        except Exception:
            pass

    def read_data(self):
        """
        Read available data from the socket.
        Returns a list of parsed REC dictionaries.
        """
        records = []
        try:
            data = self.sock.recv(RECV_BUFFER_SIZE).decode("utf-8", errors="ignore")
            self._buffer += data
        except socket.timeout:
            pass
        except Exception:
            return records

        # Calibration summary answers (requested once after connecting)
        for ack in re.finditer(r'<ACK\s+ID="CALIBRATE_RESULT_SUMMARY"([^/]*?)/>', self._buffer):
            summary = {}
            for attr_match in re.finditer(r'(\w+)="([^"]*)"', ack.group(1)):
                try:
                    summary[attr_match.group(1)] = float(attr_match.group(2))
                except ValueError:
                    summary[attr_match.group(1)] = attr_match.group(2)
            self.calibration_summary = summary
        self._buffer = re.sub(r'<ACK\s+ID="CALIBRATE_RESULT_SUMMARY"[^/]*?/>', '', self._buffer)

        # Split buffer into complete XML-like lines
        while True:
            # Find a complete REC tag
            match = re.search(r'<REC\s+([^/]*?)/>', self._buffer)
            if not match:
                break

            rec_str = match.group(1)
            self._buffer = self._buffer[match.end():]

            # Parse attributes from the REC tag
            rec = {}
            for attr_match in re.finditer(r'(\w+)="([^"]*)"', rec_str):
                key, val = attr_match.group(1), attr_match.group(2)
                try:
                    rec[key] = float(val)
                except ValueError:
                    rec[key] = val
            if rec:
                records.append(rec)

        return records

    def close(self):
        """Close the connection."""
        if self.sock:
            try:
                self.disable_data_streams()
                self.sock.close()
            except Exception:
                pass
        self.connected = False


# ——— MAIN PROCESSOR CLASS —————————————————————————————————
class EyeTrackerProcessor:
    """
    Connects to Gazepoint GP3 via OpenGaze API, computes baseline + windowed
    pupillometry metrics, detects cognitive load, streams via LSL, and saves JSON.
    """

    def __init__(self, output_dir="./eyetracker", participant=None, fresh_baseline=False,
                 gp_host=GAZEPOINT_HOST, gp_port=GAZEPOINT_PORT):
        self.output_dir = output_dir
        self.participant = participant or "unknown"
        self.log_file = os.path.join(output_dir, "eyetracker.log")
        self.eye_data_file = os.path.join(output_dir, "eye_data.json")
        self.baseline_file = os.path.join(output_dir, "eye_baseline.json")
        # Small file rewritten every LIVE_INTERVAL: the last LIVE_HISTORY seconds of
        # gaze samples plus the latest window. The shop polls it for gaze-on-AOI.
        self.live_file = os.path.join(output_dir, "eye_live.json")

        # Create directory
        os.makedirs(output_dir, exist_ok=True)

        # A baseline file left by the previous participant must not be reused.
        if fresh_baseline and os.path.exists(self.baseline_file):
            os.remove(self.baseline_file)

        # Raw per-sample log (epoch time from this machine's clock, which the
        # browsers' Date.now() also use when everything runs on one computer).
        raw_dir = os.path.join(output_dir, "raw")
        os.makedirs(raw_dir, exist_ok=True)
        safe_pid = re.sub(r"[^A-Za-z0-9_-]", "", self.participant) or "unknown"
        self.raw_file_path = os.path.join(raw_dir, f"{safe_pid}_{int(time.time())}.csv")
        self._raw_lock = threading.Lock()
        self._raw_file = open(self.raw_file_path, "w", newline="")
        self._raw_writer = csv.writer(self._raw_file)
        self._raw_writer.writerow([
            "epoch_ms", "gp_time_s", "gp_counter", "fpogx", "fpogy", "fpogd", "fpogid", "fpogv",
            "lpmm", "rpmm", "lpmmv", "rpmmv", "bkid", "marker",
        ])

        # Configure logging
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
            handlers=[
                logging.StreamHandler(),
                logging.FileHandler(self.log_file),
            ],
        )
        self.logger = logging.getLogger("eyetracker")

        # Gazepoint connection
        self.gp_conn = GazepointConnection(host=gp_host, port=gp_port)

        # Data buffers (timestamp, value) tuples
        self.pupil_left_mm = deque(maxlen=5000)
        self.pupil_right_mm = deque(maxlen=5000)
        self.fixations = deque(maxlen=5000)       # (timestamp, x, y, duration)
        self.blinks = deque(maxlen=1000)           # timestamps of blink events
        self.gaze_points = deque(maxlen=5000)      # (timestamp, x, y)
        # Every sample received: (timestamp, pupil_valid, gaze_valid, in_blink).
        # Used for the validity gate and for the time base of the blink rate.
        self.sample_log = deque(maxlen=20000)
        # Recent samples for eye_live.json: (epoch_ms, x, y, gaze_valid, pupil_mm|None)
        self.live_samples = deque(maxlen=int(SAMPLE_RATE_HZ * LIVE_HISTORY * 2))
        self.last_live_write = 0.0
        self.latest_window = None
        self.entries = []
        # GP3 clock → epoch: offset fixed at the first sample, reset if TIME restarts
        self.gp_time_offset = None
        self.last_gp_time = None
        self.last_blink_id = 0

        # LSL stream: 6 channels
        self.stream_info = StreamInfo(
            "EyeTracker_CognitiveLoad", "Gaze", 6, 0, "float32", "eyeuid12345"
        )
        self.lsl_outlet = StreamOutlet(self.stream_info)

        # State
        self.session_start_time = None
        self.baseline_start_time = None
        self.current_window_start = None
        self.baseline_metrics = {}
        self.baseline_complete = False
        self._shutdown_requested = False

        # Cognitive load tracking
        self.cognitive_load_streak = 0.0

        # AOI definitions — updated via API from the frontend
        # Format: { "element_id": { "x": 0.1, "y": 0.2, "width": 0.3, "height": 0.1 } }
        # Coordinates are normalized (0-1) relative to screen
        self.aoi_definitions = {}
        self.aoi_file = os.path.join(output_dir, "aoi_definitions.json")

        # JSON data tracking
        self.current_sequence = 0
        self.reset_json_file()

        # Try to load existing baseline
        self.load_baseline_from_file()

        # Monitoring control
        self.monitoring_mode = False

    def reset_json_file(self):
        """Reset the JSON file with an empty structure for a new session."""
        data = {"entries": [], "current_sequence": 0}
        self.entries = []
        with open(self.eye_data_file, "w") as f:
            json.dump(data, f, indent=2)
        self.logger.info(f"Reset eye data file at {self.eye_data_file}")

    def _write_atomic(self, path, payload):
        """Write JSON via a temp file + rename, so readers never see half a file.
        On Windows the rename fails while a reader has the file open; retry briefly."""
        tmp = path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(payload, f, separators=(",", ":"))
        for _ in range(5):
            try:
                os.replace(tmp, path)
                return True
            except PermissionError:
                time.sleep(0.01)
        return False

    def save_to_json(self, data_entry):
        """Append an entry and rewrite eye_data.json (kept in memory: windows now
        arrive every second, so re-reading the growing file each time is avoided)."""
        try:
            self.current_sequence += 1
            data_entry["sequence_number"] = self.current_sequence
            self.entries.append(data_entry)
            ok = self._write_atomic(
                self.eye_data_file,
                {"entries": self.entries, "current_sequence": self.current_sequence},
            )
            if not ok:
                self.logger.warning("eye_data.json busy; will be rewritten with the next window")
            return ok
        except Exception as e:
            self.logger.error(f"Error saving to eye data file: {e}")
            return False

    def write_live_file(self, force=False):
        """Last LIVE_HISTORY s of samples + latest window, for the shop's gaze rules."""
        now = time.time()
        if not force and now - self.last_live_write < LIVE_INTERVAL:
            return
        self.last_live_write = now
        cutoff_ms = (now - LIVE_HISTORY) * 1000
        samples = [list(s) for s in self.live_samples if s[0] >= cutoff_ms]
        expected = SAMPLE_RATE_HZ * LIVE_HISTORY
        gaze_valid = sum(1 for s in samples if s[3])
        payload = {
            "epoch_ms": round(now * 1000),
            "participant": self.participant,
            "fields": ["epoch_ms", "x", "y", "gaze_valid", "pupil_mm"],
            "samples": samples,
            "gaze_valid_fraction": round(gaze_valid / max(expected, len(samples)), 3) if samples else 0.0,
            "monitoring": self.monitoring_mode,
            "latest_window": self.latest_window,
        }
        try:
            self._write_atomic(self.live_file, payload)
        except Exception as e:
            self.logger.error(f"Error writing live file: {e}")

    def update_aoi_definitions(self, aoi_data):
        """Update AOI definitions from the frontend."""
        self.aoi_definitions = aoi_data
        # Persist to file so it survives reconnects
        try:
            with open(self.aoi_file, "w") as f:
                json.dump(aoi_data, f, indent=2)
            self.logger.info(f"Updated AOI definitions: {len(aoi_data)} regions")
        except Exception as e:
            self.logger.error(f"Error saving AOI definitions: {e}")

    def load_aoi_definitions(self):
        """Load AOI definitions from file if they exist."""
        if os.path.exists(self.aoi_file):
            try:
                with open(self.aoi_file, "r") as f:
                    self.aoi_definitions = json.load(f)
                self.logger.info(f"Loaded {len(self.aoi_definitions)} AOI definitions")
            except Exception:
                pass

    def detect_aoi_hits(self, gaze_x, gaze_y):
        """
        Check which AOIs are hit by the current gaze point.
        Returns dict of { aoi_id: hit_count }.
        """
        hits = {}
        for aoi_id, rect in self.aoi_definitions.items():
            x = rect.get("x", 0)
            y = rect.get("y", 0)
            w = rect.get("width", 0)
            h = rect.get("height", 0)
            if x <= gaze_x <= x + w and y <= gaze_y <= y + h:
                hits[aoi_id] = hits.get(aoi_id, 0) + 1
        return hits

    # ── Connection ────────────────────────────────────────

    def connect(self):
        """Connect to Gazepoint Control and enable data streams."""
        max_attempts = 3
        for attempt in range(1, max_attempts + 1):
            try:
                self.logger.info(f"Connection attempt {attempt}/{max_attempts} to Gazepoint Control...")
                emit_status("connecting")
                self.gp_conn.connect()
                self.logger.info("Connected to Gazepoint Control successfully.")
                emit_status("connected")

                # Enable the data streams we need
                self.gp_conn.enable_data_streams()
                self.logger.info("Data streams enabled (fixation, pupil, blink, time)")
                # Ask for the result of the calibration run in Gazepoint Control
                # (average error in pixels and number of valid points; audit D9).
                self.gp_conn.send_command('<GET ID="CALIBRATE_RESULT_SUMMARY" />')
                return True

            except ConnectionError as e:
                self.logger.error(f"Connection attempt {attempt} failed: {e}")
                if attempt < max_attempts:
                    time.sleep(2)
                else:
                    emit_status("connection_failed", {"error": str(e)})
                    return False

        return False

    # ── Data Processing ───────────────────────────────────

    def process_record(self, rec):
        """Process a single REC data packet from Gazepoint Control."""
        # Timestamp = GP3 TIME (when the sample was taken) mapped to the epoch
        # clock with an offset fixed at the first sample. Using the time the
        # socket was read (as before) shifts samples by the read latency and
        # bunches them together when reads are delayed.
        gp_time = rec.get("TIME")
        if isinstance(gp_time, float):
            if self.gp_time_offset is None or (self.last_gp_time is not None and gp_time < self.last_gp_time):
                self.gp_time_offset = time.time() - gp_time
            self.last_gp_time = gp_time
            timestamp = self.gp_time_offset + gp_time
        else:
            timestamp = time.time()

        if self.session_start_time is None:
            self.session_start_time = timestamp
            self.baseline_start_time = timestamp
            self.current_window_start = timestamp
            self.logger.info(f"Session started at {datetime.now()}")

        # Diagnostic: log the first few records to see what fields the GP3 sends
        if not hasattr(self, '_diag_count'):
            self._diag_count = 0
        if self._diag_count < 5:
            self._diag_count += 1
            self.logger.info(f"[DIAG] REC fields ({self._diag_count}/5): {list(rec.keys())}")
            pupil_fields = {k: rec[k] for k in rec if any(p in k.upper() for p in ['LP', 'RP', 'PMM'])}
            self.logger.info(f"[DIAG] Pupil-related fields: {pupil_fields}")

        # ── Pupil data ──────────────────────────────────────
        # Millimetres only (LPMM/RPMM with their own validity flags). There is
        # deliberately no fallback to LPD (pixels) or LPS (scale): mixing units
        # in one window or against a mm baseline produces meaningless changes.
        lpmm = rec.get("LPMM", 0)
        rpmm = rec.get("RPMM", 0)
        lpmmv = rec.get("LPMMV", 0)
        rpmmv = rec.get("RPMMV", 0)

        if lpmmv and lpmm and lpmm > 0:
            self.pupil_left_mm.append((timestamp, lpmm))
        if rpmmv and rpmm and rpmm > 0:
            self.pupil_right_mm.append((timestamp, rpmm))

        # Fixation data
        fpogx = rec.get("FPOGX", None)
        fpogy = rec.get("FPOGY", None)
        fpogd = rec.get("FPOGD", 0)       # fixation duration
        fpogv = rec.get("FPOGV", 0)        # fixation valid

        if fpogx is not None and fpogy is not None and fpogv:
            self.fixations.append((timestamp, fpogx, fpogy, fpogd))
            self.gaze_points.append((timestamp, fpogx, fpogy))

        self.write_raw_row([
            round(timestamp * 1000, 1), rec.get("TIME", ""), rec.get("CNT", ""),
            fpogx if fpogx is not None else "", fpogy if fpogy is not None else "",
            fpogd, rec.get("FPOGID", ""), fpogv,
            lpmm or "", rpmm or "", lpmmv, rpmmv, rec.get("BKID", 0), "",
        ])

        # Blink data: BKID is the blink's ID on every sample of that blink and
        # 0 otherwise, so a blink is counted once, when a new ID first appears.
        bkid = rec.get("BKID", 0) or 0
        if bkid > 0 and bkid != self.last_blink_id:
            self.blinks.append(timestamp)
            self.last_blink_id = bkid

        pupil_valid = bool((lpmmv and lpmm and lpmm > 0) or (rpmmv and rpmm and rpmm > 0))
        gaze_valid = bool(fpogx is not None and fpogy is not None and fpogv)
        self.sample_log.append((timestamp, pupil_valid, gaze_valid, bkid > 0))

        pupil_now = None
        if pupil_valid:
            vals = [v for v, ok in ((lpmm, lpmmv), (rpmm, rpmmv)) if ok and v and v > 0]
            pupil_now = round(float(np.mean(vals)), 3)
        self.live_samples.append((
            round(timestamp * 1000),
            round(float(fpogx), 4) if fpogx is not None else None,
            round(float(fpogy), 4) if fpogy is not None else None,
            1 if gaze_valid else 0,
            pupil_now,
        ))

    def write_raw_row(self, row):
        with self._raw_lock:
            self._raw_writer.writerow(row)

    def write_marker(self, label):
        """Phase / sync marker from the session runner, on the same clock as samples."""
        epoch_ms = round(time.time() * 1000, 1)
        self.write_raw_row([epoch_ms] + [""] * 12 + [label])
        with self._raw_lock:
            self._raw_file.flush()
        return epoch_ms

    def compute_baseline(self):
        """Compute baseline pupil metrics from the calibration period."""
        self.logger.info("Computing pupil baseline metrics...")
        self.logger.info(
            f"Pupil buffer sizes: left={len(self.pupil_left_mm)}, right={len(self.pupil_right_mm)}"
        )

        left_vals = [v for t, v in self.pupil_left_mm if v > 0]
        right_vals = [v for t, v in self.pupil_right_mm if v > 0]

        if not left_vals and not right_vals:
            self.logger.warning(
                "WARNING: No valid pupil data collected during baseline! "
                "Check that Gazepoint Control is calibrated and the participant's "
                "eyes are visible to the tracker. Pupil fields (LPMM/LPD/LPS) may "
                "not be present in the REC data."
            )

        avg_left = float(np.mean(left_vals)) if left_vals else 0
        avg_right = float(np.mean(right_vals)) if right_vals else 0
        avg_pupil = (avg_left + avg_right) / 2 if (avg_left and avg_right) else max(avg_left, avg_right)

        # Baseline fixation duration
        fix_durations = [d for _, _, _, d in self.fixations if d > 0]
        avg_fix_dur = float(np.mean(fix_durations)) if fix_durations else 0.25

        # Baseline blink rate (blinks per minute) over the time the eyes were
        # actually tracked (valid samples + blink samples), not wall-clock time.
        tracked = sum(1 for _, pv, gv, bk in self.sample_log if pv or gv or bk)
        tracked_s = max(1.0, tracked / SAMPLE_RATE_HZ)
        blink_rate = len(self.blinks) / (tracked_s / 60.0)
        n_samples = len(self.sample_log)
        valid_fraction = (
            sum(1 for _, pv, _, _ in self.sample_log if pv) / max(n_samples, 1)
        )

        self.baseline_metrics = {
            "pupil_left_mm": avg_left,
            "pupil_right_mm": avg_right,
            "pupil_avg_mm": avg_pupil,
            "fixation_duration_s": avg_fix_dur,
            "blink_rate_per_min": blink_rate,
            "pupil_valid_fraction": round(valid_fraction, 3),
        }

        b = self.baseline_metrics
        self.logger.info(
            f"Baseline: pupil_avg={b['pupil_avg_mm']:.2f}mm, "
            f"fix_dur={b['fixation_duration_s']:.3f}s, "
            f"blink_rate={b['blink_rate_per_min']:.1f}/min"
        )

        # Stream baseline via LSL
        self.lsl_outlet.push_sample([
            avg_left, avg_right, avg_pupil,
            0.0, 0.0,  # no gaze position for baseline
            0.0  # cognitive load = 0 at baseline
        ])

        self.save_baseline_to_file()

    def save_baseline_to_file(self):
        """Persist baseline to disk."""
        baseline_data = {
            "timestamp": datetime.now().isoformat(),
            "baseline_metrics": self.baseline_metrics,
            "baseline_duration": BASELINE_DURATION,
        }
        try:
            with open(self.baseline_file, "w") as f:
                json.dump(baseline_data, f, indent=2)
            self.logger.info(f"Baseline saved to {self.baseline_file}")
        except Exception as e:
            self.logger.error(f"Error saving baseline: {e}")

    def load_baseline_from_file(self):
        """Load baseline from persistent file if it exists."""
        if os.path.exists(self.baseline_file):
            try:
                with open(self.baseline_file, "r") as f:
                    data = json.load(f)
                self.baseline_metrics = data.get("baseline_metrics", {})
                required = ["pupil_avg_mm", "fixation_duration_s", "blink_rate_per_min"]
                if all(k in self.baseline_metrics for k in required):
                    self.baseline_complete = True
                    b = self.baseline_metrics
                    self.logger.info(
                        f"Loaded baseline: pupil_avg={b['pupil_avg_mm']:.2f}mm, "
                        f"fix_dur={b['fixation_duration_s']:.3f}s, "
                        f"blink_rate={b['blink_rate_per_min']:.1f}/min"
                    )
                    return True
            except Exception as e:
                self.logger.error(f"Error loading baseline: {e}")

        self.logger.info("No valid baseline found, will calibrate")
        return False

    def save_baseline_to_json(self):
        """Save baseline entry to the main data file."""
        entry = {
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "eye_data": {
                "is_baseline": True,
                "baseline_metrics": self.baseline_metrics,
                "interpretation": "Baseline pupil measurements established for cognitive load detection",
            },
        }
        self.save_to_json(entry)

    def calculate_cognitive_load(self, pupil_change_pct, fix_dur_change_pct, blink_rate_change_pct):
        """
        Calculate cognitive load score (0.0–1.0) from multi-metric changes.

        Higher pupil dilation = higher cognitive load
        Longer fixation durations = higher cognitive load
        Lower blink rates = higher cognitive load (concentration)
        """
        pupil_component = min(1.0, max(0, pupil_change_pct / 30.0))      # 30% dilation = max
        fix_component = min(1.0, max(0, fix_dur_change_pct / 50.0))      # 50% increase = max
        blink_component = min(1.0, max(0, -blink_rate_change_pct / 40.0))  # 40% decrease = max

        score = (
            pupil_component * WEIGHT_PUPIL +
            fix_component * WEIGHT_FIXATION +
            blink_component * WEIGHT_BLINK
        )
        return round(min(1.0, max(0.0, score)), 4)

    def evaluate_cognitive_load_elevated(self, level):
        """
        Detect sustained elevated cognitive load with weighted accumulation.
        Mirrors watch.py's evaluate_stress_elevated logic.
        """
        # Increments were tuned for one window every 5 s; scale for the 1 s step.
        k = WINDOW_STEP / WINDOW_DURATION
        if level == "Invalid":
            return self.cognitive_load_streak >= 4.0  # unknown: leave the streak as it is
        if level == "High":
            self.cognitive_load_streak += 1.5 * k
        elif level == "Moderate":
            self.cognitive_load_streak += 0.7 * k
        else:
            self.cognitive_load_streak = max(0, self.cognitive_load_streak - 0.5 * k)

        return self.cognitive_load_streak >= 4.0

    def process_window(self):
        """Compute windowed eye metrics, detect cognitive load, stream & save."""
        now = time.time()
        window_start = now - WINDOW_DURATION

        # ── Pupil metrics ────────────────────
        left_vals = [v for t, v in self.pupil_left_mm if t >= window_start and v > 0]
        right_vals = [v for t, v in self.pupil_right_mm if t >= window_start and v > 0]

        avg_left = float(np.mean(left_vals)) if left_vals else 0
        avg_right = float(np.mean(right_vals)) if right_vals else 0
        avg_pupil = (avg_left + avg_right) / 2 if (avg_left and avg_right) else max(avg_left, avg_right)

        baseline_pupil = self.baseline_metrics.get("pupil_avg_mm", 1)
        pupil_change_pct = 100 * (avg_pupil - baseline_pupil) / baseline_pupil if baseline_pupil else 0

        # ── Fixation metrics ─────────────────
        window_fixations = [(t, x, y, d) for t, x, y, d in self.fixations if t >= window_start and d > 0]
        fix_durations = [d for _, _, _, d in window_fixations]
        avg_fix_dur = float(np.mean(fix_durations)) if fix_durations else 0
        fix_count = len(window_fixations)

        baseline_fix = self.baseline_metrics.get("fixation_duration_s", 1)
        fix_dur_change_pct = 100 * (avg_fix_dur - baseline_fix) / baseline_fix if baseline_fix else 0

        # ── Gaze position (average over window) ──
        window_gaze = [(x, y) for t, x, y in self.gaze_points if t >= window_start]
        avg_gaze_x = float(np.mean([x for x, y in window_gaze])) if window_gaze else 0.5
        avg_gaze_y = float(np.mean([y for x, y in window_gaze])) if window_gaze else 0.5

        # ── Saccade / spatial metrics (logged only; NOT part of the load score) ──
        # Stuyven et al. (2000): cognitive load changes saccadic behaviour.
        # Array (2026): low vs high load during online shopping differs mainly
        # in the spatial spread of gaze. A jump of the fixation point between
        # consecutive samples marks a saccade (GP3 reports fixation centroids).
        jumps = [
            float(np.hypot(x2 - x1, y2 - y1))
            for (x1, y1), (x2, y2) in zip(window_gaze, window_gaze[1:])
        ]
        saccades = [j for j in jumps if j > SACCADE_MIN_JUMP]
        saccade_rate = len(saccades) / WINDOW_DURATION  # per second of window
        mean_saccade_amplitude = float(np.mean(saccades)) if saccades else 0.0
        gaze_dispersion = (
            float(np.sqrt(np.var([x for x, _ in window_gaze]) + np.var([y for _, y in window_gaze])))
            if len(window_gaze) > 1 else 0.0
        )

        # ── Validity gate ────────────────────
        # Fraction of the samples a 60 Hz tracker should have delivered in this
        # window that carry a valid pupil. Lost tracking used to give pupil and
        # fixation changes of -100% and a blink rate of 0, which the formula
        # turned into exactly 0.15 ("low load"). Below MIN_VALID_FRACTION the
        # window is "Invalid" and gets no score at all.
        win_samples = [s for s in self.sample_log if s[0] >= window_start]
        expected = SAMPLE_RATE_HZ * WINDOW_DURATION
        pupil_valid_n = sum(1 for s in win_samples if s[1])
        gaze_valid_n = sum(1 for s in win_samples if s[2])
        tracked_n = sum(1 for s in win_samples if s[1] or s[2] or s[3])
        denom = max(expected, len(win_samples))
        valid_fraction = pupil_valid_n / denom
        gaze_valid_fraction = gaze_valid_n / denom
        window_valid = valid_fraction >= MIN_VALID_FRACTION and bool(left_vals or right_vals)

        # ── Blink metrics ────────────────────
        # Rate over the time the eyes were tracked, not the whole window.
        window_blinks = [t for t in self.blinks if t >= window_start]
        tracked_s = tracked_n / SAMPLE_RATE_HZ
        blink_rate = len(window_blinks) / (tracked_s / 60.0) if tracked_s > 0 else 0.0
        baseline_blink = self.baseline_metrics.get("blink_rate_per_min", 1)
        blink_change_pct = 100 * (blink_rate - baseline_blink) / baseline_blink if baseline_blink else 0
        if not fix_durations:
            fix_dur_change_pct = 0.0  # no fixation in the window: no evidence either way

        # ── Cognitive load ───────────────────
        if window_valid:
            cognitive_load = self.calculate_cognitive_load(
                pupil_change_pct, fix_dur_change_pct, blink_change_pct
            )
            level = (
                "High" if cognitive_load > 0.7
                else ("Moderate" if cognitive_load > 0.4 else "Low")
            )
        else:
            cognitive_load = None
            level = "Invalid"
        elevated = self.evaluate_cognitive_load_elevated(level)

        # ── AOI hits in this window ──────────
        aoi_hits = {}
        for t, x, y in self.gaze_points:
            if t >= window_start:
                hits = self.detect_aoi_hits(x, y)
                for aoi_id, count in hits.items():
                    aoi_hits[aoi_id] = aoi_hits.get(aoi_id, 0) + count

        self.logger.info(
            f"Window → cognitive_load={level} "
            f"(score={'n/a' if cognitive_load is None else f'{cognitive_load:.3f}'}, "
            f"valid={valid_fraction:.0%}, pupil_change={pupil_change_pct:+.1f}%, "
            f"streak={self.cognitive_load_streak:.1f})"
            + (" !!! ELEVATED !!!" if elevated else "")
        )

        # ── Stream via LSL ───────────────────
        self.lsl_outlet.push_sample([
            avg_left, avg_right, avg_pupil,
            avg_gaze_x, avg_gaze_y,
            cognitive_load if cognitive_load is not None else float("nan"),
        ])

        # ── Save to JSON ─────────────────────
        timestamp_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        entry = {
            "timestamp": timestamp_str,  # local time, no zone — prefer epoch_ms
            "epoch_ms": round(now * 1000),
            "window_start_ms": round(window_start * 1000),
            "participant": self.participant,
            "eye_data": {
                "is_baseline": False,
                "valid": window_valid,
                "pupil_valid_fraction": round(valid_fraction, 3),
                "gaze_valid_fraction": round(gaze_valid_fraction, 3),
                "samples_received": len(win_samples),
                "pupil_left_mm": round(avg_left, 3),
                "pupil_right_mm": round(avg_right, 3),
                "pupil_avg_mm": round(avg_pupil, 3),
                "pupil_change_pct": round(pupil_change_pct, 2),
                "fixation_count": fix_count,
                "mean_fixation_duration_ms": round(avg_fix_dur * 1000, 1),
                "gaze_x": round(avg_gaze_x, 4),
                "gaze_y": round(avg_gaze_y, 4),
                "blink_rate_per_min": round(blink_rate, 1),
                "saccade_rate_per_s": round(saccade_rate, 3),
                "mean_saccade_amplitude": round(mean_saccade_amplitude, 4),
                "gaze_dispersion": round(gaze_dispersion, 4),
                "cognitive_load_score": cognitive_load,
                "cognitive_load_level": level,
                "cognitive_load_elevated": elevated,
                "aoi_hits": aoi_hits,
                "interpretation": self.get_interpretation(level, cognitive_load, elevated),
                "feedback": self.get_feedback(level, cognitive_load, elevated),
            },
        }
        self.save_to_json(entry)
        self.latest_window = entry
        self.write_live_file(force=True)

        # ── Emit status for Node.js ──────────
        emit_status("window_processed", {
            "valid": window_valid,
            "pupil_valid_fraction": round(valid_fraction, 3),
            "cognitive_load_level": level,
            "cognitive_load_score": cognitive_load,
            "cognitive_load_elevated": elevated,
            "pupil_avg_mm": round(avg_pupil, 3),
            "pupil_change_pct": round(pupil_change_pct, 2),
            "aoi_hits": aoi_hits,
            "sequence": self.current_sequence,
            "epoch_ms": entry["epoch_ms"],
            "saccade_rate_per_s": round(saccade_rate, 3),
            "mean_saccade_amplitude": round(mean_saccade_amplitude, 4),
            "gaze_dispersion": round(gaze_dispersion, 4),
        })

    def get_interpretation(self, level, score, elevated):
        if level == "Invalid":
            return "Too little valid pupil data in this window (tracking lost); no load score."
        if elevated:
            return "Sustained high cognitive load detected — user may be struggling with a deceptive UI element."
        elif level == "High":
            return "High cognitive load detected — significant pupil dilation above baseline."
        elif level == "Moderate":
            return "Moderate cognitive load — some deviation from baseline pupil size."
        return "Low cognitive load — pupil metrics near baseline."

    def get_feedback(self, level, score, elevated):
        if level == "Invalid":
            return "No load estimate: tracking lost."
        if elevated:
            return "Sustained elevated cognitive load detected. Intervention recommended."
        elif level == "High":
            return "High cognitive load detected. User may need assistance."
        elif level == "Moderate":
            return "Moderate cognitive load. Monitoring continues."
        return "Cognitive load within normal range."

    # ── Monitoring ────────────────────────────────────────

    def start_monitoring(self):
        """Start the monitoring phase."""
        if not self.baseline_complete:
            self.logger.warning("Cannot start monitoring without baseline")
            return False

        self.monitoring_mode = True
        self.current_window_start = time.time()
        self.logger.info("Started monitoring phase — collecting gaze + pupil data continuously")
        emit_status("monitoring_started")
        return True

    def run_data_collection(self):
        """
        Main data collection loop.
        Reads from Gazepoint Control socket, processes records,
        handles baseline and window processing.
        Automatically starts monitoring after baseline completes.
        """
        self.logger.info("Starting data collection loop...")

        while not self._shutdown_requested:
            try:
                records = self.gp_conn.read_data()
                for rec in records:
                    self.process_record(rec)
                if self.gp_conn.calibration_summary is not None and not getattr(self, "_calibration_emitted", False):
                    self._calibration_emitted = True
                    cal = self.gp_conn.calibration_summary
                    self.logger.info(f"Calibration summary from Gazepoint Control: {cal}")
                    emit_status("calibration", {
                        "average_error_px": cal.get("AVE_ERROR"),
                        "valid_points": cal.get("VALID_POINTS"),
                        "raw": cal,
                    })

                now = time.time()

                # Baseline collection
                if (
                    not self.baseline_complete
                    and self.session_start_time
                    and now - self.session_start_time >= BASELINE_DURATION
                ):
                    self.compute_baseline()
                    self.baseline_complete = True
                    self.current_window_start = now
                    emit_status("baseline_complete", self.baseline_metrics)
                    self.save_baseline_to_json()
                    self.logger.info("Baseline calibration complete.")
                    # Auto-start monitoring after baseline
                    self.start_monitoring()

                # Window processing during monitoring
                elif (
                    self.baseline_complete
                    and self.monitoring_mode
                    and self.current_window_start
                    and now - self.current_window_start >= WINDOW_STEP
                    and self.session_start_time
                    and now - self.session_start_time >= WINDOW_DURATION
                ):
                    self.process_window()
                    self.current_window_start = now

                if self.session_start_time:
                    self.write_live_file()

                # Small sleep to avoid busy-waiting
                time.sleep(0.01)

            except socket.timeout:
                continue
            except Exception as e:
                self.logger.error(f"Error in data collection: {e}")
                time.sleep(0.1)

    def stop(self):
        """Stop the processor."""
        self.logger.info("Stopping eye tracker processor...")
        self._shutdown_requested = True
        self.monitoring_mode = False
        self.gp_conn.close()
        with self._raw_lock:
            self._raw_file.flush()
            self._raw_file.close()
        if getattr(self, "luminance", None):
            self.luminance.stop_event.set()
        emit_status("stopped")


# ——— STDIN LISTENER (for AOI updates from Node.js) ——————————————
def stdin_listener(processor):
    """
    Listen on stdin for JSON commands from the Node.js parent process.
    Commands:
      {"type": "update_aoi", "aoi": {...}}
      {"type": "mark", "label": "phase2_start"}
      {"type": "stop"}
    """
    try:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                cmd = json.loads(line)
                if cmd.get("type") == "update_aoi":
                    processor.update_aoi_definitions(cmd.get("aoi", {}))
                    emit_status("aoi_updated", {"count": len(cmd.get("aoi", {}))})
                elif cmd.get("type") == "mark":
                    epoch_ms = processor.write_marker(str(cmd.get("label", "")))
                    emit_status("marker", {"label": cmd.get("label"), "epoch_ms": epoch_ms})
                elif cmd.get("type") == "stop":
                    processor._shutdown_requested = True
                    break
            except json.JSONDecodeError:
                pass
    except EOFError:
        processor._shutdown_requested = True


# ——— ENTRY POINT ——————————————————————————————————————————
def main():
    global BASELINE_DURATION
    parser = argparse.ArgumentParser(description="Eye Tracker Processor for Dark Pattern Study")
    parser.add_argument(
        "--output-dir",
        default="./eyetracker",
        help="Directory to store eye tracking data files (default: ./eyetracker)",
    )
    parser.add_argument(
        "--auto-calibrate",
        action="store_true",
        help="Start calibration automatically without prompting",
    )
    parser.add_argument("--participant", default=None, help="Participant ID for the raw sample file")
    parser.add_argument("--gp-host", default=GAZEPOINT_HOST, help="Gazepoint Control host (default 127.0.0.1)")
    parser.add_argument("--gp-port", type=int, default=GAZEPOINT_PORT, help="Gazepoint Control port (default 4242)")
    parser.add_argument(
        "--baseline-seconds",
        type=float,
        default=BASELINE_DURATION,
        help="Length of the resting pupil baseline (Phase 0 uses 60)",
    )
    parser.add_argument(
        "--no-luminance",
        action="store_true",
        help="Do not sample the screen luminance (it is logged by default; needs Pillow)",
    )
    parser.add_argument(
        "--fresh-baseline",
        action="store_true",
        help="Delete any baseline left by a previous participant and record a new one",
    )
    args = parser.parse_args()

    BASELINE_DURATION = args.baseline_seconds

    proc = EyeTrackerProcessor(
        output_dir=args.output_dir,
        participant=args.participant,
        fresh_baseline=args.fresh_baseline,
        gp_host=args.gp_host,
        gp_port=args.gp_port,
    )

    # Handle SIGTERM for clean shutdown
    def handle_sigterm(*_):
        proc._shutdown_requested = True
        proc.monitoring_mode = False

    signal.signal(signal.SIGTERM, handle_sigterm)
    if platform.system() != "Windows":
        signal.signal(signal.SIGINT, handle_sigterm)

    # Load existing AOI definitions
    proc.load_aoi_definitions()

    # Connect to Gazepoint Control
    if not proc.connect():
        emit_status("start_failed")
        print("Failed to connect to Gazepoint Control. Make sure it is running and the GP3 is calibrated.")
        sys.exit(1)

    proc.luminance = None
    if not args.no_luminance:
        lum_path = proc.raw_file_path.replace(".csv", "_luminance.csv")
        try:
            proc.luminance = LuminanceSampler(proc, lum_path)
            proc.luminance.start()
            emit_status("luminance", {"ok": True, "file": os.path.basename(lum_path)})
        except Exception as e:
            proc.logger.warning(f"Screen luminance not recorded: {e}")
            emit_status("luminance", {"ok": False, "error": str(e)})

    emit_status("device_ready", {"baseline_complete": proc.baseline_complete})

    # Start stdin listener thread (for AOI updates from Node.js)
    stdin_thread = threading.Thread(target=stdin_listener, args=(proc,), daemon=True)
    stdin_thread.start()

    # Handle existing baseline or start fresh calibration
    if proc.baseline_complete:
        print("\nExisting pupil baseline found!")
        b = proc.baseline_metrics
        print(f"Baseline: pupil_avg={b['pupil_avg_mm']:.2f}mm")
        proc.save_baseline_to_json()
        proc.start_monitoring()
    else:
        print("\nPupil Baseline Calibration:")
        print(f"Please look naturally at the screen for {int(BASELINE_DURATION)} seconds.")

        if args.auto_calibrate:
            print("Auto-calibrate mode: starting immediately...")
        else:
            print("Press Enter to start calibration: ", end="", flush=True)
            input()

        emit_status("calibrating")
        proc.logger.info("Starting pupil baseline calibration...")

    # Single continuous data collection loop (handles both calibration + monitoring)
    print("\nCollecting eye tracking data...")
    proc.run_data_collection()

    print("\nEye tracking session complete.")
    emit_status("session_complete")
    proc.stop()


if __name__ == "__main__":
    main()

