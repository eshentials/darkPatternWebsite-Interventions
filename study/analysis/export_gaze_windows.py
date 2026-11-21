#!/usr/bin/env python3
"""
Exports raw GP3 gaze as fixed-length, labelled time-series windows for training
a cognitive-load classifier, following "Cognitive load classification during
online shopping using deep learning on time series eye movement indices"
(Array 29, 2026, 100669). They classified low vs high load from raw eye-movement
time series (best model ALSTM-FCN), validated against NASA-TLX, and found the
low/high difference was mainly spatial.

    python3 study/analysis/export_gaze_windows.py [--window-s 5] [--hz 60]

Output: study/analysis/output/gaze_windows.npz
  X       float32 [n_windows, n_samples, 4]  channels: gaze_x, gaze_y, pupil_mm, fixation_duration_s
  meta    one row per window (participant, arm, phase, start time, labels)

Labels
  phase0_load   "low" = Phase 0 rest (after the eye baseline), "high" = mental arithmetic.
                Clean, within-person labels for training.
  site_tlx_high 1 if the participant's raw NASA-TLX for that site is above their own median
                across the three sites (Phase 1–3 windows only). Weaker labels, for testing transfer.

This is OFFLINE analysis. The live adaptive engine keeps the pre-registered
pupil-based load index; a trained classifier can be compared against it, or
proposed for a follow-up study.
"""
from __future__ import annotations

import argparse
import glob
import json
from pathlib import Path

import numpy as np
import pandas as pd

from build_exposures import (STUDY, REPO, device_clock_offset, load_arms, load_session_log,
                             load_site_ratings, phase_windows)

EYE_BASELINE_S = 30  # matches the runner's PHASE0.eyeBaselineSeconds


def load_raw(pid: str, offset_ms: float) -> pd.DataFrame:
    files = [f for f in sorted(glob.glob(str(REPO / "eyetracker" / "raw" / f"{pid}_*.csv")))
             if not f.endswith("_luminance.csv")]  # screen-luminance files (since 18 Nov 2026)
    if not files:
        return pd.DataFrame()
    raw = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    raw = raw[raw["marker"].isna()].copy()
    for col in ("epoch_ms", "fpogx", "fpogy", "fpogd", "lpmm", "rpmm", "lpmmv", "rpmmv"):
        raw[col] = pd.to_numeric(raw.get(col), errors="coerce")
    raw["epoch_ms"] -= offset_ms
    raw["pupil_mm"] = pd.concat([raw["lpmm"].where(raw["lpmmv"] == 1),
                                 raw["rpmm"].where(raw["rpmmv"] == 1)], axis=1).mean(axis=1)
    return raw.sort_values("epoch_ms").reset_index(drop=True)


def resample(raw: pd.DataFrame, t0: float, window_s: float, hz: int) -> np.ndarray | None:
    """Window [t0, t0+window_s) on a fixed grid; None if > 30% of samples are missing."""
    grid = t0 + np.arange(int(window_s * hz)) * (1000 / hz)
    seg = raw[(raw["epoch_ms"] >= t0 - 100) & (raw["epoch_ms"] < t0 + window_s * 1000 + 100)]
    if len(seg) < 2:
        return None
    channels = []
    for col in ("fpogx", "fpogy", "pupil_mm", "fpogd"):
        valid = seg.dropna(subset=[col])
        if len(valid) < 0.7 * len(grid):
            return None
        channels.append(np.interp(grid, valid["epoch_ms"], valid[col]))
    return np.stack(channels, axis=1).astype(np.float32)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--window-s", type=float, default=5.0)
    parser.add_argument("--hz", type=int, default=60, help="resampling rate (GP3: 60 Hz; GP3 HD: 150 Hz)")
    parser.add_argument("--out", default=str(STUDY / "analysis" / "output" / "gaze_windows.npz"))
    args = parser.parse_args()

    arms = load_arms()
    X, meta = [], []
    for session in sorted((STUDY / "sessions").glob("*")):
        pid = session.name
        slog = load_session_log(pid)
        raw = load_raw(pid, device_clock_offset(slog, "eye"))
        if raw.empty:
            continue
        windows = phase_windows(slog)
        ratings = load_site_ratings(pid)
        tlx = {p: r["tlx"] for p, r in ratings.items() if not np.isnan(r["tlx"])}
        tlx_median = float(np.median(list(tlx.values()))) if tlx else np.nan

        spans = []
        if "rest" in windows:
            spans.append(("phase0_rest", 0, windows["rest"][0] + EYE_BASELINE_S * 1000, windows["rest"][1]))
        if "arith" in windows:
            spans.append(("phase0_arith", 0, *windows["arith"]))
        spans += [(f"phase{p}", p, *windows[p]) for p in (1, 2, 3) if p in windows]

        for label, phase, start, end in spans:
            t = start
            while t + args.window_s * 1000 <= end:
                window = resample(raw, t, args.window_s, args.hz)
                if window is not None:
                    X.append(window)
                    meta.append({
                        "participant_id": pid,
                        "arm": arms.get(pid),
                        "segment": label,
                        "phase": phase,
                        "start_epoch_ms": t,
                        "phase0_load": {"phase0_rest": "low", "phase0_arith": "high"}.get(label),
                        "site_tlx_high": (int(tlx[phase] > tlx_median) if phase in tlx else None),
                    })
                t += args.window_s * 1000

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    if not X:
        print("No gaze windows found (needs study/sessions/<pid>/ and eyetracker/raw/<pid>_*.csv).")
        return
    meta_df = pd.DataFrame(meta)
    np.savez_compressed(out, X=np.stack(X), meta=meta_df.to_json(orient="records"))
    meta_df.to_csv(out.with_suffix(".csv"), index=False)
    print(f"Wrote {len(X)} windows of {args.window_s:g} s × {args.hz} Hz × 4 channels to {out}")
    print(meta_df.groupby("segment").size().to_string())


if __name__ == "__main__":
    main()
