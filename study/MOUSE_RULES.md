# Mouse tracking: rule base

Mouse tracking replaced the hBand heart-rate band. The band reacted over seconds, depended on skin contact and posture, and often sent no RR intervals, so it could not separate one choice from the next. The cursor is recorded continuously at no cost and tells us about each individual decision.

Code: `src/components/MouseTracker.jsx`. The file is identical in all three shops, so Phases 1–3 are measured the same way. Analysis: `mouse_columns()` and `mouse_phase_summary()` in `study/analysis/build_exposures.py`. Each constant in the code is tagged with its rule number below, and the two must be changed together.

**Role in the experiment.** Mouse tracking is a recorded outcome, identical in both arms. It does **not** drive any intervention. The adaptive arm's only mouse-based trigger is the hover-before-click rule, which was already part of the design (`TIME_THRESHOLDS.hoverDwellMs` = 400 ms, T1 and T4). R2 uses the same 400 ms, so a "considered" hover means the same thing in the trigger and in the analysis.

## R1 Sampling and storage

| Rule | Value | Why |
|---|---|---|
| Sample rate | `pointermove` at most every **20 ms (≤ 50 Hz)** | Above the ~40–60 Hz used by MouseTracker-style studies; enough for curvature without flooding the log |
| Raw buffer | last **10 s**, held in memory only | Raw points are never logged. This keeps the log small and avoids keeping a continuous record of the participant's hand movements |
| Coordinates | page pixels (scroll included) | A path stays correct if the page scrolls in the middle of it |
| Logged events | `mouse_hover`, `mouse_idle`, `mouse_decision`, `mouse_window` | Each carries participant, phase, site, arm and `epoch_ms`, like every other event |

## R2 Hover (attention with the hand)

The cursor enters and leaves any element tagged `data-aoi-id` (dark-pattern elements, decision options, intervention cards).

| Rule | Threshold | Meaning |
|---|---|---|
| Pass-through | dwell **< 100 ms** | Cursor crossing on its way elsewhere. Not logged |
| Hover | dwell **≥ 100 ms** | Logged with `dwell_ms`, `pattern_type`, `option_role` |
| Considered | dwell **≥ 400 ms** | `considered = true`. Same value as the adaptive hover trigger |

Analysis columns per tactic: `Mouse_Hover_Pattern_ms` (total dwell on that tactic's elements) and `Mouse_Considered_Hovers`.

## R3 Decision reach (the core measure)

Each click on a button, link, input or decision option produces a `mouse_decision` event that describes the **final reach**: the movement that led to the click.

**Segmenting.** Walk back from the click until there is a pause of **≥ 1000 ms** with no movement (the start of the final reach), going back at most **5000 ms**. A reach is **not scored** if it has fewer than **5 points** or covers less than **50 px** straight-line distance (for example a click without moving, or a double-click). The event is still logged, with `scorable = false` and the reason.

**Measures** (from mouse-tracking research: Freeman & Ambady, 2010; Kieslich & Henninger, 2017, *mousetrap*; Stillman, Shen & Ferguson, 2018):

| Measure | Definition | What it indicates |
|---|---|---|
| `mad_px`, `mad_ratio` | Maximum perpendicular deviation from the straight start→click line. The ratio divides it by the straight-line length, so it can be compared across screen distances | Pull toward another option during the choice |
| `auc_ratio` | Area between the path and the straight line, divided by the straight-line length squared | Total curvature |
| `straightness` | Path length ÷ straight-line length (1 = perfectly straight) | Indirect movement |
| `x_flips`, `y_flips` | Direction reversals. A reversal counts only after **≥ 10 px** of movement the other way (filters out hand tremor) | Vacillating between options |
| `hesitations`, `hesitation_ms` | Pauses of **≥ 300 ms** inside the reach | Stopping to reconsider part-way |
| `competitor_ms` | Time the cursor spent inside the **other** option of a binary decision (`data-option-role` manipulative ↔ resistant) | Direct attraction to the alternative |
| `movement_ms`, `click_latency_ms`, `peak_speed_px_ms` | Duration of the reach, time from the last movement to the click, fastest segment | Speed and confidence |
| `path` | The reach down-sampled to ≤ 40 points `[x, y, ms]` | Plots only |

**Classification** (`trajectory_class`), checked in this order:

| Class | Rule |
|---|---|
| `changed_mind` | `competitor_ms` ≥ **100 ms**, **or** `x_flips` ≥ **3**, **or** `mad_ratio` ≥ **0.50** |
| `direct` | `mad_ratio` < **0.10** and `x_flips` ≤ **1** and no hesitation |
| `slightly_curved` | `mad_ratio` < **0.25** |
| `curved` | everything else |

Logic: if the cursor actually entered the other option, or reversed three or more times, the participant moved toward one choice and then switched, whatever the overall curve. A path that stays within 10 % of the straight line, with at most one reversal and no pause, is treated as a decision made before moving.

**Binary decisions only (since 18 Nov 2026).** Reach-trajectory measures come from two-choice laboratory tasks, where the start point and the two options are fixed. In free browsing only the two yes/no decisions come close to that: the membership upsell (join vs decline, confirmshaming) and the cancellation step (pause vs cancel, obstruction), with the option IDs in `DECISION_PAGES`. The analysis fills the `Decision_*` columns (`Decision_Trajectory_Class`, `Decision_MAD_Ratio`, `Decision_AUC_Ratio`, `Decision_X_Flips`, `Decision_Hesitations`, `Decision_Competitor_ms`, `Decision_Movement_ms`) from the **last scorable** click on those decisions only; for every other tactic they stay empty. Hover measures (R2) are still computed for every tactic. All trajectory results are **exploratory**: the thresholds and classes are not validated for web shopping, so report the raw values (MAD ratio, x-flips) next to the classes.

## R4 Idle and disengagement

| Rule | Threshold | Use |
|---|---|---|
| Idle episode | no movement for **≥ 2000 ms** | `mouse_idle` with `idle_ms`. Reading or thinking with the hand at rest |
| Disengaged | idle for **≥ 30 s** | `disengaged = true`. Flags possible task-unrelated time; reported, and a phase with > 2 such episodes is checked by hand |

## R5 Activity windows

Every **5 s** (the same length as the eye-tracker load windows, so the two can be joined by `epoch_ms`): `distance_px`, `samples`, `clicks`, `scroll_events`, `idle_ms`, `pointer_type`, `page_hidden`.

Per phase (`participants_wide.csv`): `Mouse_Distance_px_P{1,2,3}`, `Mouse_Idle_Share_P*`, `Mouse_Disengaged_Episodes_P*`, `Mouse_Decisions_Scored_P*` (all scorable clicks, a data-quality check), `Mouse_Binary_Decisions_Scored_P*`, and, from the binary decisions only, `Mouse_ChangedMind_Share_P*` and `Mouse_Median_MAD_Ratio_P*`.

## R6 Device and data quality

- A **wired mouse** at the default pointer speed with browser zoom at 100 %. The runner will not start the rest period until the experimenter ticks this. Trackpad paths are shorter and jerkier, so they cannot be compared with mouse paths.
- `pointer_type` is logged. Any `touch` or `pen` value flags the phase. (Browsers report trackpads as `mouse`, so the checkbox is the real control.)
- The per-phase trajectory summaries need at least one scorable binary decision; with only two per shop, read them per decision rather than as a phase average.

## Hypotheses this supports (exploratory)

1. **Hidden conflict.** On trials where a participant falls for a tactic, a `changed_mind` or high-MAD reach shows they were pulled toward resisting. Analysis: Resisted × trajectory class.
2. **Arm effect on deliberation.** Phase 2 `Decision_MAD_Ratio` (upsell and cancellation) and `Mouse_Considered_Hovers` by arm. Adaptive prompts arrive at the moment of hovering, so their effect on curvature should show if they change the decision as it happens.
3. **Transfer.** The change from Phase 1 to Phase 3 in `Mouse_ChangedMind_Share` and `Mouse_Hover_Pattern_ms`, by arm. More deliberate reaching on the unaided Phase 3 shop points to a learned habit rather than reliance on the prompt.
4. **Gaze–hand agreement.** First option fixated (eye) compared with the option that had the highest `competitor_ms` (hand). When the two disagree, it suggests the option was looked at but not considered.
