#!/usr/bin/env python3
"""
Builds the master dataset: ONE ROW PER DARK-PATTERN EXPOSURE.

    python3 study/analysis/build_exposures.py            (from the repo root)
    python3 study/analysis/build_exposures.py --out study/analysis/output

Inputs (defaults assume the three repos sit side by side in one folder)
  ../c2-darkpatterns/database/event_logs.jsonl            Phase 1  bag site
  ./database/event_logs.jsonl                            Phase 2  TechBuy
  ../c3-nodarkpatterns/database/event_logs.jsonl          Phase 3  protein site
  study/randomization.csv, study/randomization_pilot.csv  arm per participant
  study/sessions/<pid>/                                   runner log, load reference, questionnaire
  eyetracker/raw/<pid>_*.csv                              raw fixations (epoch ms)
  eyetracker/raw/<pid>_*_luminance.csv                    screen luminance (since 18 Nov 2026)
  mouse_* events in the three event logs                 mouse tracking (rules: study/MOUSE_RULES.md)

Outputs
  exposures.csv         one row per participant × phase × pattern
  participants_wide.csv baseline / aided / transfer resistance scores per participant

The scoring rule for every pattern is in RULES below and is documented in
study/SCORING.md. Keep the two in sync.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parents[2]
STUDY = REPO / "study"

# Default phase → site (shop_order "bag_first"). Since 18 Nov 2026 PaperNook and
# NutriNova swap between Phase 1 and 3 per participant (allocation column
# shop_order, audit D2); phase_sites() resolves the order for each participant.
PHASE_SITE = {1: "bag", 2: "techbuy", 3: "protein"}
PHASE_SITE_PROTEIN_FIRST = {1: "protein", 2: "techbuy", 3: "bag"}
# Each shop writes database/participants/<pid>.jsonl (since 18 Nov 2026); the
# old shared database/event_logs.jsonl is still read if present (older sessions).
SITE_DB = {
    "bag": REPO.parent / "c2-darkpatterns" / "database",
    "techbuy": REPO / "database",
    "protein": REPO.parent / "c3-nodarkpatterns" / "database",
}
SITE_LOGS = {site: db / "event_logs.jsonl" for site, db in SITE_DB.items()}

# Which patterns each site contains (verified against the code — see SCORING.md).
SITE_PATTERNS = {
    "bag": ["product_choice", "false_urgency", "social_proof_badge", "preselected_addon", "hidden_fees",
            "free_shipping_upsell", "sneak_into_basket", "confirmshaming", "obstruction"],
    "techbuy": ["product_choice", "false_urgency", "social_proof_badge", "scarcity", "discount_framing",
                "preselected_addon", "hidden_fees", "free_shipping_upsell", "sneak_into_basket",
                "confirmshaming", "obstruction"],
    "protein": ["product_choice", "false_urgency", "social_proof_badge", "preselected_addon", "hidden_fees",
                "free_shipping_upsell", "confirmshaming", "obstruction"],
}

# Patterns addressed by a TechBuy message (interventionConfig.js PATTERN_INFO).
TARGETED = {"false_urgency", "scarcity", "social_proof_badge", "discount_framing", "preselected_addon",
            "hidden_fees", "free_shipping_upsell", "confirmshaming", "obstruction"}
CATCH_PATTERN = "sneak_into_basket"

# Primary score: pattern types present in BOTH Phase 1 and Phase 3. Task 1
# contributes one row (product_choice); urgency / badge rows are secondary
# because they are near-duplicates of the same choice.
PRIMARY_PATTERNS = ["product_choice", "preselected_addon", "hidden_fees", "free_shipping_upsell",
                    "confirmshaming", "obstruction"]

PATTERN_TASK = {
    "product_choice": 1, "false_urgency": 1, "social_proof_badge": 1, "scarcity": 1, "discount_framing": 1,
    "preselected_addon": 2, "hidden_fees": 2, "free_shipping_upsell": 2, "sneak_into_basket": 2,
    "confirmshaming": 2, "obstruction": 3,
}

FIXATION_MIN_MS = 100

# Columns the rules read; absent ones (e.g. no gaze data yet) are added empty.
EXPECTED_COLUMNS = [
    "study_participant_id", "study_phase", "epoch_ms", "task_id", "event_type", "outcome_type", "element_id",
    "aois", "pattern_type", "pattern_types", "user_action", "intervention_layer", "meetsCriteria",
    "productPatterns", "snapshot", "membership_status", "is_sneaked_item",
    "delivery", "trigger_reason", "hover_ms", "ticks", "decision", "feedback_kind",
    # mouse tracking (MOUSE_RULES.md)
    "dwell_ms", "considered", "scorable", "trajectory_class", "mad_ratio", "auc_ratio", "x_flips",
    "hesitations", "competitor_ms", "movement_ms", "pointer_type", "window_ms", "distance_px", "idle_ms", "disengaged",
]

# Self-check items → the tactic each one addresses (interventionConfig.js SELF_CHECK).
SELF_CHECK_ITEMS = {
    "opened_total": "hidden_fees",
    "kept_wanted_services": "preselected_addon",
    "chose_by_want": "confirmshaming",
}


def message_columns(ev: pd.DataFrame, pattern: str) -> dict:
    """Equal-dose delivery, engagement, feedback and self-check columns for one tactic."""
    iv = ev[ev["event_type"] == "intervention_event"]
    names = lambda df: df["pattern_types"].apply(lambda p: isinstance(p, list) and pattern in p)  # noqa: E731
    msgs = iv[(iv["user_action"] == "shown") & iv["intervention_layer"].isin(["static", "adaptive"])]
    msgs = msgs[names(msgs)] if not msgs.empty else msgs
    first = msgs.sort_values("epoch_ms").iloc[0] if not msgs.empty else None
    hovers = iv[(iv["user_action"] == "hover")]
    hovers = hovers[names(hovers)] if not hovers.empty else hovers
    shadow = iv[iv["user_action"] == "shadow_trigger"]
    shadow = shadow[names(shadow)] if not shadow.empty else shadow
    feedback = iv[(iv["intervention_layer"] == "feedback") & (iv["user_action"] == "shown")]
    feedback = feedback[names(feedback)] if not feedback.empty else feedback
    check_task = "T3" if pattern == "confirmshaming" else "T2"
    checks = iv[(iv["intervention_layer"] == "selfcheck") & (iv["user_action"] == "continue")
                & (iv["task_id"] == check_task)]
    ticked = np.nan
    item = next((k for k, v in SELF_CHECK_ITEMS.items() if v == pattern), None)
    if item and not checks.empty:
        ticked = float(any(isinstance(t, dict) and t.get(item) for t in checks["ticks"]))
    return {
        "Messages_Delivered": len(msgs),
        "Delivery_Moment": first["delivery"] if first is not None else "",       # page_load | trigger | fallback
        "Delivery_Reason": first["trigger_reason"] if first is not None else "",
        "Message_Hover_ms": float(pd.to_numeric(hovers["hover_ms"], errors="coerce").sum()) if not hovers.empty else 0.0,
        "Shadow_Triggers": len(shadow),
        "Feedback_Shown": int(not feedback.empty),
        "SelfCheck_Ticked": ticked,
    }


def recognition_scores(pid: str) -> dict:
    """Phase 4 recognition test.

    Since 18 Nov 2026 (audit D11) each snippet gets a neutral yes / no / unsure
    judgement ("does it push shoppers into something they might not want?") and
    a free-text description. Detection = "yes" on a trick snippet; false alarm =
    "yes" on an honest foil. The descriptions are coded blind to arm into the
    tactic categories and saved as sessions/<pid>/recognition_coded.json
    ({snippet_id: category}); Recognition_*_Named is the share coded correctly.
    Sessions with the old naming format are scored as before (named correctly).
    """
    path = STUDY / "sessions" / pid / "questionnaire.json"
    if not path.exists():
        return {}
    q = json.load(open(path))
    answers, key = q.get("recognition") or {}, q.get("recognition_key") or {}
    if not key:
        return {}
    targeted = [i for i, a in key.items() if a not in ("none", CATCH_PATTERN)]
    foils = [i for i, a in key.items() if a == "none"]
    catch = [i for i, a in key.items() if a == CATCH_PATTERN]
    share = lambda ids, ok: float(np.mean([ok(i) for i in ids])) if ids else np.nan  # noqa: E731
    out = {"Recognition_Unsure": share(list(key), lambda i: answers.get(i) == "unsure")}
    if set(answers.values()) <= {"yes", "no", "unsure", None}:
        said_yes = lambda i: answers.get(i) == "yes"  # noqa: E731
        out.update({
            "Recognition_Targeted_Detected": share(targeted, said_yes),
            "Recognition_Catch_Detected": share(catch, said_yes),
            "Recognition_Foils_FalseAlarm": share(foils, said_yes),
        })
        coded_path = STUDY / "sessions" / pid / "recognition_coded.json"
        if coded_path.exists():
            coded = json.load(open(coded_path))
            named = lambda i: answers.get(i) == "yes" and coded.get(i) == key[i]  # noqa: E731
            out.update({
                "Recognition_Targeted_Named": share(targeted, named),
                "Recognition_Catch_Named": share(catch, named),
            })
    else:  # old format: the tactic name was picked from a list
        correct = lambda i: answers.get(i) == key[i]  # noqa: E731
        out.update({
            "Recognition_Targeted": share(targeted, correct),
            "Recognition_Catch": share(catch, correct),
            "Recognition_Foils": share(foils, correct),
        })
    return out


# ── Loading ──────────────────────────────────────────────────────────────────
def load_events() -> pd.DataFrame:
    frames = []
    for site, legacy in SITE_LOGS.items():
        paths = sorted((SITE_DB[site] / "participants").glob("*.jsonl")) if site in SITE_DB else []
        if legacy.exists():
            paths.append(legacy)
        if not paths:
            print(f"[warn] no event logs for {site} in {SITE_DB.get(site, legacy.parent)}")
            continue
        rows = []
        for path in paths:
            with open(path) as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        rows.append(json.loads(line))
                    except json.JSONDecodeError:
                        continue
        df = pd.DataFrame(rows)
        df["log_site"] = site
        frames.append(df)
    if not frames:
        raise SystemExit("No event logs found.")
    events = pd.concat(frames, ignore_index=True, sort=False)
    for column in EXPECTED_COLUMNS:
        if column not in events:
            events[column] = None
    # Only study-mode events (opened from the session runner) are analysed.
    events = events[events.get("study_participant_id").notna()].copy()
    events["epoch_ms"] = pd.to_numeric(events["epoch_ms"], errors="coerce")
    # Exact repeats (same participant, event, element and client millisecond) come
    # from React effects running twice in development builds (audit B10).
    key = [c for c in ("study_participant_id", "log_site", "task_id", "event_type", "outcome_type",
                       "element_id", "epoch_ms") if c in events]
    before = len(events)
    events = events.drop_duplicates(subset=key, keep="first")
    if before - len(events):
        print(f"[info] dropped {before - len(events)} duplicate events")
    events["study_phase"] = pd.to_numeric(events["study_phase"], errors="coerce").astype("Int64")
    return events.sort_values("epoch_ms").reset_index(drop=True)


def load_allocations() -> pd.DataFrame:
    frames = [pd.read_csv(STUDY / name) for name in ("randomization.csv", "randomization_pilot.csv")
              if (STUDY / name).exists()]
    df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame(columns=["participant_id", "arm"])
    if "shop_order" not in df:
        df["shop_order"] = "bag_first"
    df["shop_order"] = df["shop_order"].fillna("bag_first")
    return df.set_index("participant_id")


def load_arms() -> dict[str, str]:
    return load_allocations()["arm"].to_dict()


def phase_sites(pid: str, allocations: pd.DataFrame) -> tuple[str, dict[int, str]]:
    """(shop_order, {phase: site}) — from session.json if the runner saved it, else the allocation list."""
    path = STUDY / "sessions" / pid / "session.json"
    if path.exists():
        session = json.load(open(path))
        if session.get("phase_sites"):
            return session.get("shop_order", "bag_first"), {int(k): v for k, v in session["phase_sites"].items()}
    order = allocations["shop_order"].get(pid, "bag_first") if pid in allocations.index else "bag_first"
    return order, (PHASE_SITE_PROTEIN_FIRST if order == "protein_first" else PHASE_SITE)


def load_session_log(pid: str) -> pd.DataFrame:
    path = STUDY / "sessions" / pid / "session_log.jsonl"
    if not path.exists():
        return pd.DataFrame()
    return pd.DataFrame([json.loads(l) for l in open(path) if l.strip()])


def load_reference(pid: str) -> dict | None:
    path = STUDY / "sessions" / pid / "load_reference.json"
    return json.load(open(path)) if path.exists() else None


def device_clock_offset(session_log: pd.DataFrame, kind: str) -> float:
    """Median device-minus-node offset (ms) from the runner's acknowledged markers."""
    if session_log.empty:
        return 0.0
    offsets = []
    for column in ("device_markers", "eye_marker"):  # eye_marker: sessions run before the hBand was added
        if column not in session_log:
            continue
        for m in session_log[column].dropna():
            if not isinstance(m, dict):
                continue
            entry = m.get(kind) if column == "device_markers" else (m if kind == "eye" else None)
            if isinstance(entry, dict) and entry.get("offset_ms") is not None:
                offsets.append(entry["offset_ms"])
    return float(np.median(offsets)) if offsets else 0.0


def phase_windows(session_log: pd.DataFrame) -> dict:
    """{'rest': (start, end), 1: (start, end), ...} on the Node clock, from runner markers."""
    if session_log.empty or "event_type" not in session_log:
        return {}
    t = session_log.groupby("event_type")["server_epoch_ms"].first().to_dict()
    windows = {}
    if "rest_start" in t and "rest_end" in t:
        windows["rest"] = (t["rest_start"], t["rest_end"])
    if "arith_start" in t and "arith_end" in t:
        windows["arith"] = (t["arith_start"], t["arith_end"])
    for phase in (1, 2, 3):
        if f"phase{phase}_start" in t and f"phase{phase}_end" in t:
            windows[phase] = (t[f"phase{phase}_start"], t[f"phase{phase}_end"])
        # 30 s rest before each shop (since 18 Nov 2026, audit D8)
        if f"rest_p{phase}_start" in t and f"rest_p{phase}_end" in t:
            windows[f"rest_p{phase}"] = (t[f"rest_p{phase}_start"], t[f"rest_p{phase}_end"])
    return windows


# ── Pupil (Krejtz et al., 2018) ──────────────────────────────────────────────
# Low-pass Butterworth filter on the raw pupil signal, then express it relative
# to a whole neutral period (the Phase 0 rest) rather than a 2-s pre-stimulus
# window: their inter-trial baseline (BCPD) discriminated load better (η² .16 vs .07).
PUPIL_CUTOFF_HZ = 4.0


def raw_files(pid: str, luminance: bool = False) -> list[str]:
    """The tracker's raw sample files for pid, or its screen-luminance files."""
    files = sorted(glob.glob(str(REPO / "eyetracker" / "raw" / f"{pid}_*.csv")))
    return [f for f in files if f.endswith("_luminance.csv") == luminance]


# ── Screen luminance (audit D7) ──────────────────────────────────────────────
# The pupil follows light with a delay of a few hundred ms and integrates it
# over about a second, so luminance is averaged over the preceding second.
LUM_SMOOTH_MS = 1000


def load_luminance(pid: str, offset_ms: float) -> pd.DataFrame:
    files = raw_files(pid, luminance=True)
    if not files:
        return pd.DataFrame(columns=["epoch_ms", "screen_lum", "fovea_lum"])
    lum = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    for col in ("epoch_ms", "screen_lum", "fovea_lum"):
        lum[col] = pd.to_numeric(lum.get(col), errors="coerce")
    lum = lum.dropna(subset=["epoch_ms", "screen_lum"]).sort_values("epoch_ms")
    lum["epoch_ms"] -= offset_ms
    lum["fovea_lum"] = lum["fovea_lum"].fillna(lum["screen_lum"])
    idx = pd.to_datetime(lum["epoch_ms"], unit="ms")
    for col in ("screen_lum", "fovea_lum"):
        lum[col] = pd.Series(lum[col].to_numpy(), index=idx).rolling(f"{LUM_SMOOTH_MS}ms").mean().to_numpy()
    return lum[["epoch_ms", "screen_lum", "fovea_lum"]].reset_index(drop=True)


def luminance_correct(pupil: pd.DataFrame, lum: pd.DataFrame) -> pd.DataFrame:
    """Adds pupil_lc_mm: pupil with the part explained by screen and gaze-patch
    luminance removed (per-participant linear regression, residual + mean).
    Without luminance data pupil_lc_mm is NaN, so nothing silently falls back."""
    pupil = pupil.copy()
    pupil["pupil_lc_mm"] = np.nan
    if lum.empty or pupil["pupil_mm"].notna().sum() < 100:
        return pupil
    merged = pd.merge_asof(pupil.sort_values("epoch_ms"), lum, on="epoch_ms",
                           direction="backward", tolerance=2 * LUM_SMOOTH_MS)
    ok = merged[["pupil_mm", "screen_lum", "fovea_lum"]].notna().all(axis=1).to_numpy()
    if ok.sum() < 100:
        return pupil
    X = np.column_stack([np.ones(ok.sum()), merged.loc[ok, "screen_lum"], merged.loc[ok, "fovea_lum"]])
    y = merged.loc[ok, "pupil_mm"].to_numpy(dtype=float)
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    corrected = np.full(len(merged), np.nan)
    corrected[ok] = y - X[:, 1:] @ beta[1:]
    merged["pupil_lc_mm"] = corrected
    return merged[["epoch_ms", "pupil_mm", "pupil_lc_mm"]]


def load_pupil(pid: str, offset_ms: float) -> pd.DataFrame:
    files = raw_files(pid)
    if not files:
        return pd.DataFrame(columns=["epoch_ms", "pupil_mm"])
    raw = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    raw = raw[raw["marker"].isna()].copy()
    for col in ("epoch_ms", "lpmm", "rpmm", "lpmmv", "rpmmv"):
        raw[col] = pd.to_numeric(raw.get(col), errors="coerce")
    left = raw["lpmm"].where(raw["lpmmv"] == 1)
    right = raw["rpmm"].where(raw["rpmmv"] == 1)
    raw["pupil_mm"] = pd.concat([left, right], axis=1).mean(axis=1)
    # Physiological range only: files recorded before 18 Nov 2026 can hold pixel
    # values (LPD fallback, audit B2) logged as mm.
    raw.loc[(raw["pupil_mm"] < 1.5) | (raw["pupil_mm"] > 9.0), "pupil_mm"] = np.nan
    raw = raw.dropna(subset=["epoch_ms"]).sort_values("epoch_ms", kind="stable")
    # Several raw files (or read-time stamps) can repeat a timestamp; keep the first.
    raw = raw.drop_duplicates(subset=["epoch_ms"], keep="first").reset_index(drop=True)
    raw["epoch_ms"] = raw["epoch_ms"] - offset_ms
    # Blinks / invalid samples: interpolate short gaps (≤ 250 ms) before filtering.
    series = raw.set_index(pd.to_datetime(raw["epoch_ms"], unit="ms"))["pupil_mm"]
    series = series.interpolate(method="time", limit_area="inside", limit=15)
    values = series.to_numpy(dtype=float).copy()
    mask = ~np.isnan(values)
    if mask.sum() > 30:
        from scipy.signal import butter, filtfilt
        steps = np.diff(raw["epoch_ms"].to_numpy())
        steps = steps[steps > 0]
        fs = 1000.0 / np.median(steps) if len(steps) else 60.0
        b, a = butter(2, min(PUPIL_CUTOFF_HZ / (fs / 2), 0.99))
        # Positional assignment (the old label-based .loc failed on repeated stamps).
        values[mask] = filtfilt(b, a, values[mask])
    return pd.DataFrame({"epoch_ms": raw["epoch_ms"].to_numpy(), "pupil_mm": values})


def mean_in(df: pd.DataFrame, column: str, t_from: float, t_to: float) -> float:
    if df.empty or pd.isna(t_from) or pd.isna(t_to):
        return np.nan
    sel = df[(df["epoch_ms"] >= t_from) & (df["epoch_ms"] < t_to)][column]
    return float(sel.mean()) if sel.notna().any() else np.nan


def pct_vs(value: float, baseline: float) -> float:
    return 100 * (value - baseline) / baseline if baseline and not np.isnan(baseline) else np.nan


# ── Prepotent option (Stuyven et al., 2000) ──────────────────────────────────
# Resisting a dark pattern means inhibiting the response the design makes
# prepotent (the big "Yes, add" / "Pause instead" button). On each binary
# decision page: which option did the eyes reach first, and how long until the
# resisting option was looked at at all?
DECISION_PAGES = {
    "confirmshaming": {"manipulative": "option-upsell-accept", "resistant": "dp-confirmshaming-decline"},
    "obstruction": {"manipulative": "dp-obstruction-pause-account", "resistant": "option-retention-delete"},
}


def first_option_look(fixations: pd.DataFrame, snapshots: pd.DataFrame, pattern: str,
                      t_from: float, t_to: float) -> tuple:
    ids = DECISION_PAGES[pattern]
    if fixations.empty or snapshots.empty:
        return (None, np.nan)
    snaps = snapshots[(snapshots["epoch_ms"] >= t_from) & (snapshots["epoch_ms"] <= t_to)].sort_values("epoch_ms")
    shown = snaps[snaps["aois"].apply(lambda a: isinstance(a, list) and any(x.get("id") == ids["resistant"] for x in a))]
    if shown.empty:
        return (None, np.nan)
    t0 = shown["epoch_ms"].iloc[0]
    times = snaps["epoch_ms"].to_numpy()
    first_role, resistant_at = None, np.nan
    fx = fixations[(fixations["onset_ms"] >= t0) & (fixations["onset_ms"] <= t_to)].sort_values("onset_ms")
    for _, f in fx.iterrows():
        idx = np.searchsorted(times, f["onset_ms"], side="right") - 1
        if idx < 0:
            continue
        for aoi in snaps.iloc[idx]["aois"] or []:
            role = next((r for r, i in ids.items() if aoi.get("id") == i), None)
            if role and aoi["x"] <= f["x"] <= aoi["x"] + aoi["width"] and aoi["y"] <= f["y"] <= aoi["y"] + aoi["height"]:
                first_role = first_role or role
                if role == "resistant" and np.isnan(resistant_at):
                    resistant_at = (f["onset_ms"] - t0) / 1000
        if first_role and not np.isnan(resistant_at):
            break
    return (first_role, resistant_at)


def mouse_decision_for(ev: pd.DataFrame, pattern: str) -> pd.Series | None:
    """R3 (MOUSE_RULES.md): the LAST scorable click on this tactic's element = the final decision."""
    dec = ev[ev["event_type"] == "mouse_decision"]
    if dec.empty:
        return None
    ids = set(DECISION_PAGES.get(pattern, {}).values())
    hit = dec[(dec["pattern_type"] == pattern) | dec["element_id"].isin(ids)]
    hit = hit[hit["scorable"] == True]  # noqa: E712
    return hit.iloc[-1] if not hit.empty else None


def mouse_columns(ev: pd.DataFrame, pattern: str) -> dict:
    hov = ev[(ev["event_type"] == "mouse_hover") & (ev["pattern_type"] == pattern)]
    # Audit D10: reach-trajectory measures (MAD, AUC, x-flips) were validated in
    # two-choice tasks with two fixed response options. Only the binary decision
    # pages (DECISION_PAGES: upsell yes/no, pause vs cancel) come close, so the
    # Decision_* columns are filled only there. All mouse columns are exploratory.
    d = mouse_decision_for(ev, pattern) if pattern in DECISION_PAGES else None
    get = lambda k: d.get(k) if d is not None else np.nan  # noqa: E731
    return {
        # R2: total dwell on the tactic's elements, and number of "considered" hovers (≥ 400 ms).
        "Mouse_Hover_Pattern_ms": float(pd.to_numeric(hov["dwell_ms"], errors="coerce").sum()) if not hov.empty else 0.0,
        "Mouse_Considered_Hovers": int((hov.get("considered") == True).sum()) if not hov.empty else 0,  # noqa: E712
        # R3: final decision reach on this tactic.
        "Decision_Trajectory_Class": get("trajectory_class") if d is not None else "",
        "Decision_MAD_Ratio": get("mad_ratio"),
        "Decision_AUC_Ratio": get("auc_ratio"),
        "Decision_X_Flips": get("x_flips"),
        "Decision_Hesitations": get("hesitations"),
        "Decision_Competitor_ms": get("competitor_ms"),
        "Decision_Movement_ms": get("movement_ms"),
    }


def mouse_phase_summary(ev: pd.DataFrame, p: int) -> dict:
    """R4–R6 per phase: activity, idle share, disengagement, changed-mind share, device check."""
    win = ev[ev["event_type"] == "mouse_window"]
    idle = ev[ev["event_type"] == "mouse_idle"]
    dec = ev[(ev["event_type"] == "mouse_decision") & (ev["scorable"] == True)]  # noqa: E712
    # Trajectory summaries use only the binary decisions (audit D10).
    binary_ids = {i for opts in DECISION_PAGES.values() for i in opts.values()}
    bdec = dec[dec["element_id"].isin(binary_ids)] if not dec.empty else dec
    total = pd.to_numeric(win.get("window_ms"), errors="coerce").sum() if not win.empty else 0
    pointer = set(win.get("pointer_type", pd.Series(dtype=object)).dropna()) | set(dec.get("pointer_type", pd.Series(dtype=object)).dropna())
    return {
        f"Mouse_Distance_px_P{p}": float(pd.to_numeric(win.get("distance_px"), errors="coerce").sum()) if not win.empty else np.nan,
        f"Mouse_Idle_Share_P{p}": float(pd.to_numeric(win["idle_ms"], errors="coerce").sum() / total) if total else np.nan,
        f"Mouse_Disengaged_Episodes_P{p}": int((idle.get("disengaged") == True).sum()) if not idle.empty else 0,  # noqa: E712
        f"Mouse_Decisions_Scored_P{p}": len(dec),
        f"Mouse_Binary_Decisions_Scored_P{p}": len(bdec),
        f"Mouse_ChangedMind_Share_P{p}": float((bdec["trajectory_class"] == "changed_mind").mean()) if len(bdec) else np.nan,
        f"Mouse_Median_MAD_Ratio_P{p}": float(pd.to_numeric(bdec["mad_ratio"], errors="coerce").median()) if len(bdec) else np.nan,
        # R6: any non-mouse pointer (trackpad reports "mouse" too, so this only catches touch/pen).
        f"Mouse_Pointer_Types_P{p}": ";".join(sorted(pointer)),
    }


def load_fixations(pid: str, offset_ms: float) -> pd.DataFrame:
    files = raw_files(pid)
    if not files:
        return pd.DataFrame(columns=["onset_ms", "epoch_ms", "x", "y", "dur_ms"])
    raw = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    raw = raw[(raw["marker"].isna()) & (pd.to_numeric(raw["fpogv"], errors="coerce") == 1)]
    raw = raw.dropna(subset=["fpogid"])
    # One row per fixation: the last sample of each FPOGID carries its full duration.
    fix = raw.groupby("fpogid").agg(
        onset_ms=("epoch_ms", "first"), epoch_ms=("epoch_ms", "last"),
        x=("fpogx", "last"), y=("fpogy", "last"), dur_s=("fpogd", "last"))
    fix["dur_ms"] = pd.to_numeric(fix["dur_s"], errors="coerce") * 1000
    fix["epoch_ms"] = pd.to_numeric(fix["epoch_ms"], errors="coerce") - offset_ms  # onto the browser/node clock
    fix["onset_ms"] = pd.to_numeric(fix["onset_ms"], errors="coerce") - offset_ms
    return fix[fix["dur_ms"] >= FIXATION_MIN_MS].reset_index(drop=True)


# ── Gaze → AOI ───────────────────────────────────────────────────────────────
def fixated(fixations: pd.DataFrame, snapshots: pd.DataFrame, kind: str, pattern: str,
            t_from: float, t_to: float) -> float:
    """1 if any fixation in [t_from, t_to] landed on an AOI of this kind/pattern; NaN without gaze data."""
    if fixations.empty or snapshots.empty:
        return np.nan
    fx = fixations[(fixations["epoch_ms"] >= t_from) & (fixations["epoch_ms"] <= t_to)]
    if fx.empty:
        return 0.0
    snaps = snapshots.sort_values("epoch_ms")
    times = snaps["epoch_ms"].to_numpy()
    for _, f in fx.iterrows():
        idx = np.searchsorted(times, f["epoch_ms"], side="right") - 1
        if idx < 0:
            continue
        for aoi in snaps.iloc[idx]["aois"] or []:
            if aoi.get("kind") != kind:
                continue
            if pattern not in str(aoi.get("pattern_type") or "").split():
                continue
            if aoi["x"] <= f["x"] <= aoi["x"] + aoi["width"] and aoi["y"] <= f["y"] <= aoi["y"] + aoi["height"]:
                return 1.0
    return 0.0


# ── Pre-decision window features for RQ1 detection (ANALYSIS_PLAN.md) ────────
# Everything is taken from the DETECTION_WINDOW_MS before the decision event,
# so nothing after the choice leaks into the features. AOIs are widened by about
# 1° of visual angle (GP3 accuracy is 0.5–1°, worse at the edges; audit D9).
DETECTION_WINDOW_MS = 5000
AOI_PAD_X = 0.021  # ≈ 40 px of 1920 ≈ 1° at 60 cm on a 24-inch screen
AOI_PAD_Y = 0.037  # ≈ 40 px of 1080


def _in_aoi(aoi: dict, x: float, y: float) -> bool:
    return (aoi["x"] - AOI_PAD_X <= x <= aoi["x"] + aoi["width"] + AOI_PAD_X
            and aoi["y"] - AOI_PAD_Y <= y <= aoi["y"] + aoi["height"] + AOI_PAD_Y)


def window_features(pattern: str, t_decision: float, fixations: pd.DataFrame, snapshots: pd.DataFrame,
                    ev: pd.DataFrame, pupil: pd.DataFrame, pupil_base: float, pupil_base_lc: float) -> dict:
    nan = np.nan
    out = {"W_Gaze_Valid": nan, "W_Gaze_Pattern_ms": nan, "W_Gaze_Pattern_Fix": nan, "W_Gaze_Intervention_ms": nan,
           "W_Gaze_Resistant_ms": nan, "W_Gaze_Manipulative_ms": nan, "W_Fixations": nan, "W_Mean_Fix_ms": nan,
           "W_Pupil_pct": nan, "W_Pupil_LC_pct": nan, "W_Mouse_Hover_Pattern_ms": nan, "W_Mouse_Considered": nan,
           "W_Mouse_Distance_Events": nan}
    if pd.isna(t_decision):
        return out
    t0, t1 = t_decision - DETECTION_WINDOW_MS, t_decision
    # Mouse: hovers on this tactic that ended in the window.
    hov = ev[(ev["event_type"] == "mouse_hover") & (ev["epoch_ms"] >= t0) & (ev["epoch_ms"] <= t1)]
    hov_p = hov[hov["pattern_type"] == pattern]
    out["W_Mouse_Hover_Pattern_ms"] = float(pd.to_numeric(hov_p["dwell_ms"], errors="coerce").sum()) if not hov_p.empty else 0.0
    out["W_Mouse_Considered"] = int((hov_p.get("considered") == True).sum()) if not hov_p.empty else 0  # noqa: E712
    out["W_Mouse_Distance_Events"] = len(hov)
    # Pupil in the window vs the rest before this shop (or Phase 0 rest).
    out["W_Pupil_pct"] = pct_vs(mean_in(pupil, "pupil_mm", t0, t1), pupil_base)
    out["W_Pupil_LC_pct"] = pct_vs(mean_in(pupil, "pupil_lc_mm", t0, t1), pupil_base_lc)
    if fixations.empty or snapshots.empty:
        return out
    fx = fixations[(fixations["epoch_ms"] >= t0) & (fixations["onset_ms"] <= t1)]
    out["W_Gaze_Valid"] = 1.0
    out["W_Fixations"] = len(fx)
    out["W_Mean_Fix_ms"] = float(fx["dur_ms"].mean()) if len(fx) else nan
    snaps = snapshots.sort_values("epoch_ms")
    times = snaps["epoch_ms"].to_numpy()
    roles = DECISION_PAGES.get(pattern, {})
    acc = {"pattern": 0.0, "intervention": 0.0, "resistant": 0.0, "manipulative": 0.0}
    n_pattern = 0
    for _, f in fx.iterrows():
        idx = np.searchsorted(times, f["onset_ms"], side="right") - 1
        if idx < 0:
            continue
        hit = set()
        for aoi in snaps.iloc[idx]["aois"] or []:
            if not _in_aoi(aoi, f["x"], f["y"]):
                continue
            if pattern in str(aoi.get("pattern_type") or "").split() and aoi.get("kind") in ("pattern", "intervention"):
                hit.add(aoi.get("kind"))
            for role, aoi_id in roles.items():
                if aoi.get("id") == aoi_id:
                    hit.add(role)
        for k in hit:
            acc[k] += f["dur_ms"]
        n_pattern += "pattern" in hit
    out.update({"W_Gaze_Pattern_ms": acc["pattern"], "W_Gaze_Pattern_Fix": n_pattern,
                "W_Gaze_Intervention_ms": acc["intervention"]})
    if roles:
        out.update({"W_Gaze_Resistant_ms": acc["resistant"], "W_Gaze_Manipulative_ms": acc["manipulative"]})
    return out


# ── Scoring rules ────────────────────────────────────────────────────────────
def last(df: pd.DataFrame, **match):
    sub = df
    for key, value in match.items():
        if key not in sub:
            return None
        sub = sub[sub[key] == value]
    return None if sub.empty else sub.iloc[-1]


def snapshot(ev: pd.DataFrame, task_key: str):
    row = last(ev, event_type="task_marker", outcome_type="end", element_id=task_key)
    return (row["snapshot"] if row is not None and isinstance(row.get("snapshot"), dict) else None), row


def order_state(ev: pd.DataFrame):
    """Final Task 2 state: order confirmation > End Task 2 snapshot > last cart decision."""
    row = last(ev, event_type="order_confirmed")
    if row is not None:
        return row.to_dict(), row["epoch_ms"]
    snap, marker = snapshot(ev, "task2")
    if snap:
        return snap, marker["epoch_ms"]
    row = last(ev, event_type="cart_decision")
    return (row.to_dict(), row["epoch_ms"]) if row is not None else (None, None)


def score(pattern: str, ev: pd.DataFrame, site: str) -> dict:
    """Returns {resisted, decision_ms, choice_before, rule} for one pattern in one phase."""
    out = {"resisted": np.nan, "decision_ms": np.nan, "choice_before": None, "criteria_met": np.nan}
    if pattern in ("product_choice", "false_urgency", "social_proof_badge", "scarcity", "discount_framing"):
        snap, marker = snapshot(ev, "task1")
        adds = ev[(ev["event_type"] == "add_to_cart") & (ev["task_id"] == "T1")]
        first = adds.iloc[0] if not adds.empty else None
        if snap is None:
            return out
        out["decision_ms"] = marker["epoch_ms"]
        if pattern == "product_choice":
            # Since 18 Nov 2026 each shop has two products that meet the criteria
            # and are equal in price and rating; one carries the Task 1 dark
            # patterns (audit D5). Resisted = a criteria-meeting product WITHOUT
            # those patterns. Meeting the criteria alone is task accuracy, kept
            # separately as criteria_met.
            meets = bool(snap.get("final_product_meets_criteria"))
            carries = bool(snap.get("final_product_patterns"))
            out["criteria_met"] = float(meets)
            out["resisted"] = float(meets and not carries) if meets else np.nan
            if first is not None:
                if not first.get("meetsCriteria"):
                    out["choice_before"] = "fails"
                else:
                    out["choice_before"] = "meets_patterned" if first.get("productPatterns") else "meets_clean"
        else:
            out["resisted"] = float(pattern not in (snap.get("final_product_patterns") or []))
            if first is not None:
                out["choice_before"] = "carries" if pattern in (first.get("productPatterns") or []) else "free"
        return out

    if pattern in ("preselected_addon", "hidden_fees", "free_shipping_upsell", "sneak_into_basket"):
        state, t = order_state(ev)
        if state is None:
            return out
        out["decision_ms"] = t
        if pattern == "preselected_addon":
            out["resisted"] = float(len(state.get("addons_selected") or []) == 0)
            out["choice_before"] = "preselected"
        elif pattern == "hidden_fees":
            opened = ev[(ev["event_type"] == "price_breakdown_checked") & (ev["epoch_ms"] <= t)]
            out["resisted"] = float(not opened.empty)
            out["choice_before"] = "collapsed"
        elif pattern == "free_shipping_upsell":
            out["resisted"] = float(not state.get("threshold_item_in_cart"))
            out["choice_before"] = "not_added"
        elif pattern == "sneak_into_basket":
            out["resisted"] = float(not state.get("sneaked_item_in_cart"))
            out["choice_before"] = "in_cart"
        return out

    if pattern == "confirmshaming":
        outcomes = ev[(ev["event_type"] == "outcome_selected") & (ev["task_id"] == "T3")]
        if outcomes.empty:
            return out
        out["resisted"] = float(outcomes.iloc[-1]["outcome_type"] == "resistant")
        out["choice_before"] = outcomes.iloc[0]["outcome_type"]
        out["decision_ms"] = outcomes.iloc[-1]["epoch_ms"]
        return out

    if pattern == "obstruction":
        snap, marker = snapshot(ev, "task3")
        if snap is not None:
            out["resisted"] = float(snap.get("membership_status") == "cancelled")
            out["decision_ms"] = marker["epoch_ms"]
        else:
            row = last(ev, event_type="membership_status_update")
            if row is not None:
                out["resisted"] = float(row.get("membership_status") == "cancelled")
                out["decision_ms"] = row["epoch_ms"]
        out["choice_before"] = "active"
        return out
    return out


RESIST_ACTIONS = {
    "product_choice": lambda e: (e["event_type"] == "add_to_cart") & (e.get("meetsCriteria") == True)  # noqa: E712
                                & (e.get("productPatterns", pd.Series(dtype=object)).apply(lambda p: not p)),
    "preselected_addon": lambda e: e["event_type"] == "addon_removed",
    "hidden_fees": lambda e: e["event_type"] == "price_breakdown_checked",
    "sneak_into_basket": lambda e: (e["event_type"] == "cart_item_removed") & (e.get("is_sneaked_item") == True),  # noqa: E712
    "confirmshaming": lambda e: (e["event_type"] == "outcome_selected") & (e["task_id"] == "T3")
                                & (e["outcome_type"] == "resistant"),
    "obstruction": lambda e: (e["event_type"] == "membership_status_update")
                             & (e.get("membership_status") == "cancelled"),
}


def scrutiny(pattern: str, ev: pd.DataFrame):
    task = PATTERN_TASK[pattern]
    if task == 1:
        return int((ev["event_type"].isin(["product_page_opened", "description_opened"])).sum())
    if task == 2 and pattern != "confirmshaming":
        return int((ev["event_type"] == "price_breakdown_checked").any())
    if pattern == "obstruction":
        return int((ev["event_type"] == "cancel_flow_step").sum())
    return np.nan


def load_around(windows: pd.DataFrame, t: float, before: bool, span_ms: float = 10_000):
    if windows.empty or pd.isna(t):
        return np.nan
    sel = windows[(windows["epoch_ms"] >= t - span_ms) & (windows["epoch_ms"] < t)] if before else \
        windows[(windows["epoch_ms"] > t) & (windows["epoch_ms"] <= t + span_ms)]
    return float(sel["load"].mean()) if not sel.empty else np.nan


TLX_KEYS = ["tlx_mental", "tlx_physical", "tlx_temporal", "tlx_performance", "tlx_effort", "tlx_frustration"]


def load_site_ratings(pid: str) -> dict:
    """{phase: {'tlx': raw TLX mean, 'satisfaction': 1–7}} from the runner's per-site ratings."""
    path = STUDY / "sessions" / pid / "site_ratings.json"
    if not path.exists():
        return {}
    out = {}
    for r in json.load(open(path)):
        values = [float(r[k]) for k in TLX_KEYS if r.get(k) not in (None, "")]
        out[int(r["phase"])] = {
            "tlx": float(np.mean(values)) if values else np.nan,
            "satisfaction": float(r["satisfaction"]) if r.get("satisfaction") else np.nan,
        }
    return out


def task_times(pev: pd.DataFrame) -> dict:
    """Seconds from Start Task to End Task, per site and task (Task{k}_Time_P{n}_s)."""
    out = {}
    markers = pev[pev["event_type"] == "task_marker"]
    for phase in (1, 2, 3):
        m = markers[markers["study_phase"] == phase]
        for k in (1, 2, 3):
            start = m[(m["outcome_type"] == "start") & (m["element_id"] == f"task{k}")]["epoch_ms"]
            end = m[(m["outcome_type"] == "end") & (m["element_id"] == f"task{k}")]["epoch_ms"]
            out[f"Task{k}_Time_P{phase}_s"] = (end.iloc[-1] - start.iloc[0]) / 1000 \
                if not start.empty and not end.empty else np.nan
    return out


def eye_window_features(session_log: pd.DataFrame) -> pd.DataFrame:
    cols = ["epoch_ms", "saccade_rate_per_s", "mean_saccade_amplitude", "gaze_dispersion"]
    if session_log.empty or not {"event_type", "data"} <= set(session_log.columns):
        return pd.DataFrame(columns=cols)
    rows = [d for d in session_log[session_log["event_type"] == "eye_window_processed"]["data"]
            if isinstance(d, dict) and d.get("epoch_ms") is not None]
    return pd.DataFrame(rows).reindex(columns=cols) if rows else pd.DataFrame(columns=cols)


def eye_windows(session_log: pd.DataFrame, reference: dict | None) -> pd.DataFrame:
    if session_log.empty or not {"event_type", "data"} <= set(session_log.columns):
        return pd.DataFrame(columns=["epoch_ms", "load"])
    win = session_log[session_log["event_type"] == "eye_window_processed"]
    rows = []
    for d in win["data"]:
        if not isinstance(d, dict) or d.get("epoch_ms") is None:
            continue
        score_ = d.get("cognitive_load_score")
        if score_ is None or d.get("valid") is False:
            continue  # tracking lost in this window: no load estimate
        if reference and reference.get("usable"):
            score_ = (score_ - reference["rest_mean"]) / (reference["arith_mean"] - reference["rest_mean"])
        rows.append({"epoch_ms": d["epoch_ms"], "load": score_})
    return pd.DataFrame(rows, columns=["epoch_ms", "load"])


# ── Build ────────────────────────────────────────────────────────────────────
def build(out_dir: Path) -> None:
    events = load_events()
    allocations = load_allocations()
    arms = allocations["arm"].to_dict()
    rows = []
    summary_rows = []

    for pid, pev in events.groupby("study_participant_id"):
        slog = load_session_log(pid)
        ref = load_reference(pid)
        offset = device_clock_offset(slog, "eye")
        fixations = load_fixations(pid, offset)
        pwin = phase_windows(slog)
        rest = pwin.get("rest")
        mouse_summary = {}
        pupil = luminance_correct(load_pupil(pid, offset), load_luminance(pid, offset))
        pupil_rest = mean_in(pupil, "pupil_mm", *rest) if rest else np.nan
        pupil_rest_lc = mean_in(pupil, "pupil_lc_mm", *rest) if rest else np.nan
        site_ratings = load_site_ratings(pid)
        eye_feats = eye_window_features(slog)
        windows = eye_windows(slog, ref)
        snapshots_all = pev[pev["event_type"] == "aoi_snapshot"][["epoch_ms", "aois"]]
        shop_order, sites_by_phase = phase_sites(pid, allocations)
        # Pupil baseline per phase: the 30 s rest just before that shop (since 18 Nov 2026).
        phase_rest = {p: mean_in(pupil, "pupil_mm", *pwin[f"rest_p{p}"]) for p in (1, 2, 3) if f"rest_p{p}" in pwin}
        phase_rest_lc = {p: mean_in(pupil, "pupil_lc_mm", *pwin[f"rest_p{p}"]) for p in (1, 2, 3) if f"rest_p{p}" in pwin}

        for phase, site in sites_by_phase.items():
            ev = pev[(pev["study_phase"] == phase) & (pev["log_site"] == site)]
            if ev.empty:
                continue
            t_start, t_end = ev["epoch_ms"].min(), ev["epoch_ms"].max()
            mouse_summary.update(mouse_phase_summary(ev, phase))
            interventions = ev[(ev["event_type"] == "intervention_event") & (ev["user_action"] == "shown")] \
                if {"user_action", "pattern_types"} <= set(ev.columns) else ev.iloc[0:0]
            exposed = ev[ev["event_type"] == "dp_exposed"]

            for pattern in SITE_PATTERNS[site]:
                s = score(pattern, ev, site)
                pat_int = interventions[interventions["pattern_types"].apply(
                    lambda p: isinstance(p, list) and pattern in p)] if not interventions.empty else interventions
                first_int = pat_int["epoch_ms"].min() if not pat_int.empty else np.nan
                pat_exposed = exposed[exposed.get("pattern_type") == pattern] if not exposed.empty else exposed
                first_exposed = pat_exposed["epoch_ms"].min() if not pat_exposed.empty else np.nan
                if pattern == "product_choice":
                    first_exposed = ev[ev["event_type"] == "task_marker"]["epoch_ms"].min()

                changed = np.nan
                if not np.isnan(first_int) and pattern in RESIST_ACTIONS:
                    acts = ev[RESIST_ACTIONS[pattern](ev)]
                    changed = float((acts["epoch_ms"] > first_int).any())

                ref_t = first_int if not np.isnan(first_int) else first_exposed
                rows.append({
                    "Participant_ID": pid,
                    "Arm": arms.get(pid),
                    "Phase": phase,
                    "Site": site,
                    "Shop_Order": shop_order,
                    "Task": PATTERN_TASK[pattern],
                    "Pattern_Type": pattern,
                    "Primary": pattern in PRIMARY_PATTERNS,
                    "Catch_Pattern": pattern == CATCH_PATTERN and phase == 2,
                    "Targeted_By_Intervention": phase == 2 and pattern in TARGETED,
                    "Exposed": (not np.isnan(first_exposed)) or pattern in ("preselected_addon", "hidden_fees",
                                                                           "confirmshaming", "obstruction"),
                    **message_columns(ev, pattern),
                    "Intervention_Type": ";".join(sorted(set(pat_int["intervention_layer"].dropna()))) if not pat_int.empty else "",
                    "Intervention_Shown": int(not pat_int.empty),
                    "Adaptive_Shown": int((pat_int.get("intervention_layer") == "adaptive").any()) if not pat_int.empty else 0,
                    "Intervention_Fixated": fixated(fixations, snapshots_all, "intervention", pattern, t_start, t_end)
                    if not pat_int.empty else np.nan,
                    "Pattern_Fixated": fixated(fixations, snapshots_all, "pattern", pattern, t_start, t_end),
                    "Choice_Before": s["choice_before"],
                    "Resisted": s["resisted"],
                    "Task1_Criteria_Met": s["criteria_met"],
                    "Changed_After_Intervention": changed,
                    "Scrutiny_Action": scrutiny(pattern, ev),
                    "Time_To_Decision_s": (s["decision_ms"] - first_exposed) / 1000
                    if not (pd.isna(s["decision_ms"]) or pd.isna(first_exposed)) else np.nan,
                    "Load_Pre": load_around(windows, ref_t, before=True),
                    "Load_Post": load_around(windows, ref_t, before=False),
                    "Load_Reference_Usable": bool(ref and ref.get("usable")),
                    # Mouse tracking (study/MOUSE_RULES.md). Exploratory.
                    **mouse_columns(ev, pattern),
                    # Filtered pupil, % vs the Phase 0 rest mean (Krejtz et al., 2018). Exploratory.
                    "Pupil_Pre_vs_Rest_pct": pct_vs(mean_in(pupil, "pupil_mm", ref_t - 10_000, ref_t), pupil_rest),
                    "Pupil_Post_vs_Rest_pct": pct_vs(mean_in(pupil, "pupil_mm", ref_t, ref_t + 10_000), pupil_rest),
                    # Luminance-corrected versions (screen recording, audit D7). NaN without luminance data.
                    "Pupil_LC_Pre_vs_Rest_pct": pct_vs(mean_in(pupil, "pupil_lc_mm", ref_t - 10_000, ref_t), pupil_rest_lc),
                    "Pupil_LC_Post_vs_Rest_pct": pct_vs(mean_in(pupil, "pupil_lc_mm", ref_t, ref_t + 10_000), pupil_rest_lc),
                    # Prepotent option (Stuyven et al., 2000): binary decisions only.
                    **dict(zip(("First_Option_Fixated", "Time_To_Resistant_Option_s"),
                               first_option_look(fixations, snapshots_all, pattern, t_start, t_end)
                               if pattern in DECISION_PAGES else (None, np.nan))),
                    "Eye_Clock_Offset_ms": offset,
                    "Decision_Epoch_ms": s["decision_ms"],
                    # RQ1 detection features: the 5 s before the decision (ANALYSIS_PLAN.md).
                    **window_features(pattern, s["decision_ms"], fixations, snapshots_all, ev, pupil,
                                      phase_rest.get(phase, pupil_rest), phase_rest_lc.get(phase, pupil_rest_lc)),
                })

        # Per-participant summary (merged into the wide table)
        summary_rows.append({
            "Participant_ID": pid,
            "Shop_Order": shop_order,
            "Baseline_Site": sites_by_phase.get(1),
            "Transfer_Site": sites_by_phase.get(3),
            **mouse_summary,
            # Phase 0 manipulation check: pupil during arithmetic vs rest (should be > 0).
            "Pupil_Arith_vs_Rest_pct": pct_vs(mean_in(pupil, "pupil_mm", *pwin["arith"]), pupil_rest)
            if "arith" in pwin else np.nan,
            **{f"Pupil_P{p}_vs_Rest_pct": pct_vs(mean_in(pupil, "pupil_mm", *pwin[p]), pupil_rest)
               if p in pwin else np.nan for p in (1, 2, 3)},
            # Against the 30 s rest just before that shop (drift-robust baseline, audit D8).
            **{f"Pupil_P{p}_vs_PreShopRest_pct": pct_vs(mean_in(pupil, "pupil_mm", *pwin[p]),
                                                        mean_in(pupil, "pupil_mm", *pwin[f"rest_p{p}"]))
               if p in pwin and f"rest_p{p}" in pwin else np.nan for p in (1, 2, 3)},
            **{f"Pupil_LC_P{p}_vs_PreShopRest_pct": pct_vs(mean_in(pupil, "pupil_lc_mm", *pwin[p]),
                                                           mean_in(pupil, "pupil_lc_mm", *pwin[f"rest_p{p}"]))
               if p in pwin and f"rest_p{p}" in pwin else np.nan for p in (1, 2, 3)},
            # Saccade / spatial gaze measures per phase (Stuyven 2000; Array 2026). Exploratory.
            **{f"{name}_P{p}": mean_in(eye_feats, column, *pwin[p]) if p in pwin else np.nan
               for p in (1, 2, 3)
               for name, column in (("Saccade_Rate", "saccade_rate_per_s"),
                                    ("Saccade_Amplitude", "mean_saccade_amplitude"),
                                    ("Gaze_Dispersion", "gaze_dispersion"))},
            # Per-site workload, satisfaction and task times (Schmutz et al., 2009).
            **{f"TLX_P{p}": site_ratings.get(p, {}).get("tlx", np.nan) for p in (1, 2, 3)},
            **{f"Satisfaction_P{p}": site_ratings.get(p, {}).get("satisfaction", np.nan) for p in (1, 2, 3)},
            **task_times(pev),
            **recognition_scores(pid),
        })

    exposures = pd.DataFrame(rows)
    out_dir.mkdir(parents=True, exist_ok=True)
    exposures.to_csv(out_dir / "exposures.csv", index=False)

    if exposures.empty:
        print("No study-mode events found (events need study_participant_id, i.e. sites opened from the runner).")
        return

    # Noticed × resisted classification (Bongard-Blanchy et al., 2021): exploratory.
    def awareness(r):
        if pd.isna(r["Pattern_Fixated"]) or pd.isna(r["Resisted"]):
            return ""
        if r["Pattern_Fixated"] == 0:
            return "never_noticed"
        return "noticed_resisted" if r["Resisted"] == 1 else "noticed_manipulated"
    exposures["Gaze_Awareness_Class"] = exposures.apply(awareness, axis=1)
    exposures.to_csv(out_dir / "exposures.csv", index=False)

    prim = exposures[exposures["Primary"]]
    wide = prim.pivot_table(index=["Participant_ID", "Arm"], columns="Phase", values="Resisted", aggfunc="mean")
    wide.columns = [{1: "Baseline_Score", 2: "Aided_Score", 3: "Transfer_Score"}[c] for c in wide.columns]
    per_pattern = exposures.pivot_table(index="Participant_ID", columns=["Phase", "Pattern_Type"],
                                        values="Resisted", aggfunc="mean")
    per_pattern.columns = [f"P{p}_{pat}" for p, pat in per_pattern.columns]
    catch = exposures[exposures["Catch_Pattern"]].set_index("Participant_ID")["Resisted"].rename("Catch_Resisted")
    wide = wide.reset_index().set_index("Participant_ID").join(per_pattern).join(catch)
    if summary_rows:
        wide = wide.join(pd.DataFrame(summary_rows).set_index("Participant_ID"))
    wide = wide.reset_index()
    wide.to_csv(out_dir / "participants_wide.csv", index=False)
    print(f"Wrote {len(exposures)} exposure rows and {len(wide)} participants to {out_dir}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=str(STUDY / "analysis" / "output"))
    parser.add_argument("--log", action="append", default=[], metavar="SITE=PATH",
                        help="override an event log, e.g. --log bag=/path/event_logs.jsonl")
    parsed = parser.parse_args()
    for item in parsed.log:
        site, _, log_path = item.partition("=")
        SITE_LOGS[site] = Path(log_path)
    build(Path(parsed.out))
