#!/usr/bin/env python3
"""
Data-quality check for one session. Run within an hour of the session, before
the participant's data is copied to storage:

    python study/analysis/qc_session.py P003
    python study/analysis/qc_session.py --all          (every folder in study/sessions)

Writes study/sessions/<PID>/qc.md (for the experimenter sheet), qc.json, and
manifest.sha256 (checksums of every file that belongs to the session: the
session folder, the raw eye-tracker files and the three shop logs). Copy all of
them to storage together.

Checks (thresholds in QC below; the doc's exclusion rules):
  files           every expected file exists
  code            each shop's commit, and no uncommitted code files (else: pilot only)
  calibration     GP3 average error and valid points (Gazepoint Control summary)
  pupil validity  % samples with a valid pupil, per phase (< 60 %: drop gaze for that phase)
  luminance       screen-brightness file present and covering the session
  markers         every runner marker present, and acknowledged by the tracker
  tasks           start / end markers for Tasks 1–3 in order on every shop, order confirmed
  shop events     duplicates, blocked End Task clicks, gaze rule paused out of full screen
  arm             arm logged by TechBuy matches the allocation list
  phase 0         pupil during arithmetic > rest (the load reference works)
  mouse           scorable binary mouse decisions per shop

Status: usable · usable without gaze · pilot · excluded, with the reasons.
Needs numpy, pandas (and scipy through build_exposures).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_exposures as bx  # noqa: E402

QC = {
    "max_calibration_error_px": 50,     # ≈ 1° (runner QUALITY.maxCalibrationErrorPx)
    "min_calibration_points": 9,
    "min_pupil_valid_phase": 0.60,      # below: drop that phase from gaze / pupil analyses
    "min_luminance_coverage": 0.90,     # share of the session with a luminance sample every ≤ 1 s
}
RUNNER_MARKERS = ["rest_start", "rest_end", "arith_start", "arith_end"] + [
    f"{m}{p}_{e}" for p in (1, 2, 3) for m, e in (("rest_p", "start"), ("rest_p", "end"), ("phase", "start"), ("phase", "end"))
]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_jsonl(path: Path) -> list[dict]:
    rows = []
    if path.exists():
        for line in open(path, encoding="utf-8"):
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    return rows


def check(pid: str) -> dict:
    sdir = bx.STUDY / "sessions" / pid
    findings, reasons = [], {"excluded": [], "pilot": [], "no_gaze": []}

    def note(level: str, area: str, text: str):
        findings.append({"level": level, "area": area, "text": text})

    # ── Files ────────────────────────────────────────────────────────────────
    session = json.load(open(sdir / "session.json")) if (sdir / "session.json").exists() else {}
    expected = ["session.json", "session_log.jsonl", "calibration.json", "pre_questionnaire.json",
                "load_reference.json", "site_ratings.json", "questionnaire.json"]
    for name in expected:
        if not (sdir / name).exists():
            note("warn" if name in ("calibration.json", "load_reference.json") else "fail", "files", f"missing {name}")
    raw = bx.raw_files(pid)
    lum = bx.raw_files(pid, luminance=True)
    site_logs = {site: db / "participants" / f"{pid}.jsonl" for site, db in bx.SITE_DB.items()}
    for site, path in site_logs.items():
        if not path.exists():
            legacy = bx.SITE_LOGS[site].exists()
            note("warn" if legacy else "fail", "files",
                 f"no {site} per-participant log ({path.name})" + ("; reading the shared event_logs.jsonl" if legacy else ""))
    if not raw:
        note("fail", "files", "no raw eye-tracker file")

    # ── Allocation, order, flags, code ───────────────────────────────────────
    alloc = bx.load_allocations()
    arm = alloc["arm"].get(pid) if pid in alloc.index else None
    shop_order, sites_by_phase = bx.phase_sites(pid, alloc)
    if session.get("allocation_list") == "randomization_pilot.csv" or pid.upper().startswith("PILOT"):
        reasons["pilot"].append("pilot ID")
    for flag in session.get("flags", []):
        note("warn", "flags", f"{flag.get('flag')}: {flag.get('reason') or flag.get('error') or ''}".strip())
        if flag.get("flag") == "eye_skipped":
            reasons["no_gaze"].append(f"eye tracker skipped ({flag.get('reason')})")
    for site, v in (session.get("code_versions") or {}).items():
        files = v.get("uncommitted_code_files") or []
        if v.get("commit") is None:
            note("warn", "code", f"{site}: commit unknown ({v.get('error')})")
        elif files:
            note("fail", "code", f"{site} @ {v['commit']}: {len(files)} uncommitted code file(s), e.g. {files[:3]}")
            reasons["pilot"].append(f"code not frozen ({site})")
        else:
            note("ok", "code", f"{site} @ {v['commit']}")

    # ── Calibration ──────────────────────────────────────────────────────────
    cal = json.load(open(sdir / "calibration.json")) if (sdir / "calibration.json").exists() else None
    if cal:
        err = pd.to_numeric(cal.get("average_error_px"), errors="coerce")
        pts = pd.to_numeric(cal.get("valid_points"), errors="coerce")
        ok = err <= QC["max_calibration_error_px"] and pts >= QC["min_calibration_points"]
        note("ok" if ok else "fail", "calibration", f"average error {err} px, {pts} valid points")
        if not ok:
            reasons["no_gaze"].append(f"calibration error {err} px / {pts} points")

    # ── Runner markers and the tracker's acknowledgements ────────────────────
    slog = bx.load_session_log(pid)
    t = slog.groupby("event_type")["server_epoch_ms"].first().to_dict() if not slog.empty else {}
    missing = [m for m in RUNNER_MARKERS if m not in t]
    if missing:
        note("warn", "markers", f"missing runner markers: {', '.join(missing)}")
    else:
        note("ok", "markers", "all runner markers present")
    offset = bx.device_clock_offset(slog, "eye")
    unacked = 0
    if not slog.empty and "device_markers" in slog:
        for _, r in slog[slog["event_type"].isin(RUNNER_MARKERS)].iterrows():
            m = r.get("device_markers")
            if not (isinstance(m, dict) and isinstance(m.get("eye"), dict) and m["eye"].get("offset_ms") is not None):
                unacked += 1
    note("ok" if unacked == 0 else "warn", "markers",
         f"eye clock offset {offset:.0f} ms; {unacked} marker(s) not acknowledged by the tracker")

    # ── Pupil validity per phase, Phase 0 check ──────────────────────────────
    pwin = bx.phase_windows(slog)
    validity = {}
    if raw:
        r = pd.concat([pd.read_csv(f) for f in raw], ignore_index=True)
        r = r[r["marker"].isna()].copy()
        r["epoch_ms"] = pd.to_numeric(r["epoch_ms"], errors="coerce") - offset
        valid = (pd.to_numeric(r["lpmmv"], errors="coerce") == 1) | (pd.to_numeric(r["rpmmv"], errors="coerce") == 1)
        for key in ["rest", "arith", 1, 2, 3]:
            if key in pwin:
                sel = (r["epoch_ms"] >= pwin[key][0]) & (r["epoch_ms"] < pwin[key][1])
                expected_n = (pwin[key][1] - pwin[key][0]) / 1000 * bx_sample_rate()
                share = float(valid[sel].sum() / expected_n) if expected_n > 0 else np.nan
                validity[str(key)] = round(min(share, 1.0), 3)
        for key, label in (("rest", "Phase 0 rest"), ("arith", "Phase 0 arithmetic")):
            if key in validity:
                note("ok" if validity[key] >= QC["min_pupil_valid_phase"] else "warn", "pupil",
                     f"{label}: {validity[key]:.0%} valid pupil samples")
        for p in (1, 2, 3):
            v = validity.get(str(p))
            if v is None:
                continue
            site = sites_by_phase.get(p)
            if v < QC["min_pupil_valid_phase"]:
                note("fail", "pupil", f"Phase {p} ({site}): {v:.0%} valid pupil samples, drop gaze and pupil for this phase")
            else:
                note("ok", "pupil", f"Phase {p} ({site}): {v:.0%} valid pupil samples")
        if all(validity.get(str(p), 0) < QC["min_pupil_valid_phase"] for p in (1, 2, 3)):
            reasons["no_gaze"].append("pupil validity below threshold in every phase")
        pupil = bx.load_pupil(pid, offset)
        if "rest" in pwin and "arith" in pwin:
            rest = bx.mean_in(pupil, "pupil_mm", *pwin["rest"])
            arith = bx.mean_in(pupil, "pupil_mm", *pwin["arith"])
            diff = bx.pct_vs(arith, rest)
            note("ok" if diff > 0 else "warn", "phase 0",
                 f"pupil during arithmetic {diff:+.1f}% vs rest" + ("" if diff > 0 else " (load reference weak)"))

    # ── Luminance ────────────────────────────────────────────────────────────
    if not lum:
        note("warn", "luminance", "no screen-brightness file (pupil cannot be luminance-corrected)")
    elif "rest_start" in t and "phase3_end" in t:
        L = bx.load_luminance(pid, offset)
        span = (t["phase3_end"] - t["rest_start"]) / 1000
        inside = L[(L["epoch_ms"] >= t["rest_start"]) & (L["epoch_ms"] <= t["phase3_end"])]
        coverage = min(len(inside) * bx_lum_interval() / span, 1.0) if span > 0 else 0
        note("ok" if coverage >= QC["min_luminance_coverage"] else "warn", "luminance",
             f"screen brightness sampled for {coverage:.0%} of the session")

    # ── Shop events ──────────────────────────────────────────────────────────
    mouse = {}
    for phase, site in sites_by_phase.items():
        rows = read_jsonl(site_logs[site])
        if not rows:  # sessions before 18 Nov 2026: one shared log per shop
            rows = [r for r in read_jsonl(bx.SITE_LOGS[site]) if r.get("study_participant_id") == pid]
        ev = pd.DataFrame(rows)
        if ev.empty:
            note("fail", "tasks", f"Phase {phase} ({site}): no events")
            reasons["excluded"].append(f"no events on {site}")
            continue
        ev["epoch_ms"] = pd.to_numeric(ev["epoch_ms"], errors="coerce")
        key = [c for c in ("event_type", "outcome_type", "element_id", "task_id", "epoch_ms") if c in ev]
        dups = int(ev.duplicated(subset=key).sum())
        wrong_phase = int((pd.to_numeric(ev.get("study_phase"), errors="coerce") != phase).sum())
        tm = ev[ev["event_type"] == "task_marker"].sort_values("epoch_ms")
        seq = [f"{r['outcome_type']}:{r['element_id']}" for _, r in tm.iterrows() if r["outcome_type"] in ("start", "end")]
        want = [f"{e}:task{k}" for k in (1, 2, 3) for e in ("start", "end")]
        complete = all(w in seq for w in want)
        in_order = complete and [s for s in seq if s in want] == want
        blocked = int((tm["outcome_type"] == "end_blocked").sum())
        confirmed = int((ev["event_type"] == "order_confirmed").sum())
        paused = int(((ev["event_type"] == "gaze_check") & (ev.get("outcome_type") == "skipped_not_fullscreen")).sum()) \
            if "outcome_type" in ev else 0
        level = "ok" if complete and in_order and confirmed and not dups and not wrong_phase else "warn"
        if not complete:
            level = "fail"
            reasons["excluded"].append(f"tasks incomplete on {site} (Phase {phase})")
        note(level, "tasks", f"Phase {phase} ({site}): {len(ev)} events; tasks {'complete' if complete else 'INCOMPLETE'}"
             f"{'' if in_order or not complete else ' (out of order)'}; order confirmed {confirmed}×; "
             f"End blocked {blocked}×; duplicates {dups}; events with another phase {wrong_phase}"
             + (f"; gaze rule paused out of full screen {paused}×" if site == "techbuy" else ""))
        binary_ids = {i for opts in bx.DECISION_PAGES.values() for i in opts.values()}
        dec = ev[(ev["event_type"] == "mouse_decision") & (ev.get("scorable") == True)]  # noqa: E712
        mouse[phase] = int(dec["element_id"].isin(binary_ids).sum()) if not dec.empty else 0
        if site == "techbuy" and arm:
            logged = set(ev.loc[ev["event_type"] == "arm_assigned", "arm"].dropna()) if "arm" in ev else set()
            if logged and logged != {arm}:
                note("fail", "arm", f"TechBuy logged arm {sorted(logged)}, allocation says {arm}")
                reasons["excluded"].append("arm mismatch")
            elif logged:
                note("ok", "arm", "TechBuy arm matches the allocation list")
    note("ok" if all(v >= 1 for v in mouse.values()) else "warn", "mouse",
         "scorable binary mouse decisions per phase: " + ", ".join(f"P{p} {n}" for p, n in sorted(mouse.items())))

    # A missing final questionnaire does not exclude the session: the primary
    # outcomes are behavioural (Phases 1–3). It is listed under files above.

    # ── Status ───────────────────────────────────────────────────────────────
    if reasons["excluded"]:
        status = "excluded"
    elif reasons["pilot"]:
        status = "pilot"
    elif reasons["no_gaze"] or not raw:
        status = "usable without gaze"
    else:
        status = "usable"
    why = reasons["excluded"] or reasons["pilot"] or reasons["no_gaze"]

    # ── Manifest ─────────────────────────────────────────────────────────────
    members = sorted(p for p in sdir.rglob("*") if p.is_file() and p.name not in ("manifest.sha256",))
    members += [Path(f) for f in raw + lum] + [p for p in site_logs.values() if p.exists()]
    root = bx.REPO.parent
    lines = [f"{sha256(p)}  {p.resolve().relative_to(root.resolve()).as_posix()}" for p in members]

    result = {"participant_id": pid, "status": status, "reasons": why, "arm_known": arm is not None,
              "shop_order": shop_order, "pupil_valid": validity, "findings": findings, "thresholds": QC}
    return result, lines


def bx_sample_rate() -> float:
    return 60.0  # GP3 standard; eyetracker.py SAMPLE_RATE_HZ


def bx_lum_interval() -> float:
    return 0.25  # eyetracker.py LUMINANCE_INTERVAL


def write(pid: str, result: dict, manifest: list[str]) -> None:
    sdir = bx.STUDY / "sessions" / pid
    (sdir / "qc.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    icon = {"ok": "✓", "warn": "!", "fail": "✗"}
    md = [f"# QC {pid}", "", f"**Status: {result['status']}**"
          + (f": {'; '.join(result['reasons'])}" if result["reasons"] else ""), "",
          f"Shop order: {result['shop_order']}", ""]
    md += [f"- {icon[f['level']]} **{f['area']}**: {f['text']}" for f in result["findings"]]
    md += ["", "Record the status and reasons on the experimenter sheet. "
           "manifest.sha256 lists every file to copy to storage."]
    (sdir / "qc.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    (sdir / "manifest.sha256").write_text("\n".join(manifest) + "\n", encoding="utf-8")
    print("\n".join(md))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pid", nargs="?")
    parser.add_argument("--all", action="store_true")
    args = parser.parse_args()
    if args.all:
        pids = sorted(p.name for p in (bx.STUDY / "sessions").iterdir() if (p / "session.json").exists())
    elif args.pid:
        pids = [args.pid]
    else:
        parser.error("give a participant ID or --all")
    for pid in pids:
        if not (bx.STUDY / "sessions" / pid).exists():
            print(f"{pid}: no session folder")
            continue
        result, manifest = check(pid)
        write(pid, result, manifest)
        print()


if __name__ == "__main__":
    main()
