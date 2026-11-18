# Running the study

The three sites live in three repos and are also kept as branches of this repo:

| Branch in this repo | Upstream repo | Folder | Phase | Port |
|---|---|---|---|---|
| `main` / `study-redesign` | eshentials/darkPatternWebsite-Interventions | `darkPatternWebsite-Interventions` | 2 · TechBuy | 5182 |
| `c2-darkpatterns` | Eshani-Fanclub/c2-darkpatterns | `c2-darkpatterns` | 1 · PaperNook | 5181 |
| `c3-nodarkpatterns` | Eshani-Parulekar-Fanclub/c3-nodarkpatterns | `c3-nodarkpatterns` | 3 · NutriNova | 5183 |

Put the three folders side by side; the shared `UnifiedDatabase.csv` sits next to them (or set `UNIFIED_DB_PATH`).

See `DESIGN.md` (arms, hypotheses, decisions), `SCORING.md` (coverage matrix, resisted rules), `ANALYSIS_PLAN.md`, `QUESTIONNAIRE.md`, and `LITERATURE.md` (the papers behind the load and gaze measures, and exactly how cognitive load is calculated and used).

## One-time setup

```bash
npm install                                  # in each of the three folders
pip install -r study/requirements.txt        # numpy, pylsl (optional), pandas, scipy
```

The randomization list `randomization.csv` (P001–P042, static vs adaptive, seed 69917951) is already generated. Do not regenerate it; the script refuses to overwrite it. A 6-person pilot list (`PILOT01`–`PILOT06`) is in `randomization_pilot.csv`.

## Recording devices

Run everything (Gazepoint Control, the three sites, the runner, the browser) on **one computer**, so all logs share one clock. Gazepoint Control is Windows software, so in practice that is the Windows lab PC; use `study\start-all.ps1` there.

| Device | How it connects | Script (started by the runner) | Raw file | Used for |
|---|---|---|---|---|
| Gazepoint GP3 | Gazepoint Control's OpenGaze server, TCP 127.0.0.1:4242 (`GAZEPOINT_HOST` / `--gp-host` to change) | `eyetracker/eyetracker.py` | `eyetracker/raw/<pid>_*.csv`: every sample (fixation x/y/duration/id, pupils, blink, GP3 time and counter) | Gaze on patterns and interventions; pupil-based load (live input to the adaptive arm, plus a measure) |
| Mouse | Wired USB mouse, default pointer speed, browser zoom 100 % (no trackpad) | `src/components/MouseTracker.jsx` in all three shops | `mouse_hover`, `mouse_decision`, `mouse_idle`, `mouse_window` events in each shop's `database/event_logs.jsonl` | Measure only: hover dwell, decision-reach curvature, idle time. Rules: `study/MOUSE_RULES.md` |

The runner starts the eye tracker in Phase 0, before the rest period, writes every phase marker into its raw file and logs its clock offset (`device_markers` in `session_log.jsonl`). Mouse data needs no separate recorder: the shops log it with every other event, on the browser clock.

**Pilot check for the mouse:** look at `Mouse_Decisions_Scored_P*`. Most key decisions should be scorable (reach ≥ 50 px).

## Each session

1. Plug in the wired mouse (disable or move away the trackpad). Start Gazepoint Control and calibrate the participant.
2. `bash study/start-all.sh` (Windows: `powershell -ExecutionPolicy Bypass -File study\start-all.ps1`), then open http://localhost:5180 (the runner checks that all three sites respond).
3. Enter the Participant ID and click **Start session**. The ID must be in the list, and a second session with the same ID is refused.
4. **Phase 0.** Confirm consent, tick the **wired mouse** check, then **Start eye tracker**. This records the raw gaze file and starts a fresh pupil baseline. The rest period cannot start until the mouse is confirmed and the eye tracker is running or explicitly skipped. Run **60 s rest**, then **60 s arithmetic**. The runner stores the participant's load reference.
5. **Phases 1–3.** Click **Open site** for each phase in turn. After **Mark phase complete**, the participant rates that site (NASA-TLX + satisfaction) before the next one opens. The site opens with `?pid=…&phase=…`; the participant logs in and follows the Start/End Task buttons in the header. Run the browser **full screen** so the AOI coordinates match the eye tracker. Click **Mark phase complete** after Task 3.
6. **Phase 4.** Open the questionnaire (participant), then the debrief, then **End session** (stops both recorders).

Never type `?arm=` in a URL during real sessions. It only works when there is no Participant ID, and the site then shows a black "DEV" label in the corner. If you see that label in a session, the site was not opened from the runner.

## Where data goes

| What | Where |
|---|---|
| Site events (every click, task snapshot, intervention, AOI snapshot) | `database/event_logs.jsonl` in each repo |
| Runner log (phase markers, eye windows, clock offsets) | `study/sessions/<pid>/session_log.jsonl` |
| Load reference | `study/sessions/<pid>/load_reference.json` |
| Questionnaire | `study/sessions/<pid>/questionnaire.json` |
| Raw gaze (one row per sample, epoch ms) | `eyetracker/raw/<pid>_<start>.csv` |

`study/sessions/`, `study/analysis/output/`, and `eyetracker/raw/` are git-ignored so participant data is not pushed to GitHub. `database/event_logs.jsonl` is still tracked in all three repos; untrack it (`git rm --cached`) before real data collection if the repos are public.

## Analysis

```bash
python3 study/analysis/build_exposures.py   # → study/analysis/output/exposures.csv, participants_wide.csv
python3 study/analysis/analyze.py           # primary ANCOVA + H1/H3 + literature-based exploratory checks
python3 study/analysis/export_gaze_windows.py  # labelled gaze time-series windows for a load classifier
Rscript study/analysis/robustness_glmer.R   # mixed logistic robustness check
```

## Clocks

Everything runs on one computer, so the browsers (`Date.now()`), the runner (Node) and the eye tracker (Python `time.time()`) share the system clock. The runner measures the recorder's offset at every marker (`device_markers.eye.offset_ms`), and every site event carries both `epoch_ms` (browser) and `server_epoch_ms`. The analysis applies each device's median offset to its timestamps. If you move the eye tracker to a second computer, this no longer holds: sync the clocks (NTP) and check the offsets in the pilot.
