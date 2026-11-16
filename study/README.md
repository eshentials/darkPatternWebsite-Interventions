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
pip install -r study/requirements.txt        # numpy, bleak (hBand), pylsl (optional), pandas, scipy
```

The randomization list `randomization.csv` (P001–P042, static vs adaptive, seed 69917951) is already generated. Do not regenerate it; the script refuses to overwrite it. A 6-person pilot list (`PILOT01`–`PILOT06`) is in `randomization_pilot.csv`.

## Recording devices

Run everything (Gazepoint Control, the three sites, the runner, the browser) on **one computer**, so all logs share one clock. Gazepoint Control is Windows software, so in practice that is the Windows lab PC; use `study\start-all.ps1` there.

| Device | How it connects | Script (started by the runner) | Raw file | Used for |
|---|---|---|---|---|
| Gazepoint GP3 | Gazepoint Control's OpenGaze server, TCP 127.0.0.1:4242 (`GAZEPOINT_HOST` / `--gp-host` to change) | `eyetracker/eyetracker.py` | `eyetracker/raw/<pid>_*.csv`: every sample (fixation x/y/duration/id, pupils, blink, GP3 time and counter) | Gaze on patterns and interventions; pupil-based load (live input to the adaptive arm, plus a measure) |
| hBand heart-rate watch | Bluetooth LE, standard Heart Rate Service (0x180D / 0x2A37); found by the name "hBand" (`HR_DEVICE_NAME`, or `HR_DEVICE_ADDRESS` if several are nearby) | `heartrate/hrband.py` | `heartrate/raw/<pid>_*.csv`: heart rate per notification, RR intervals when the band sends them, skin contact | Measure only: heart rate and HRV per phase and around patterns. Never triggers anything |

The runner starts both in Phase 0, before the rest period, so the rest period is the baseline for both. It writes every phase marker into both raw files and logs each device's clock offset (`device_markers` in `session_log.jsonl`). If the band drops out, `hrband.py` writes an `hr_disconnected` marker and reconnects by itself.

**Pilot check for the hBand:** many wrist bands send heart rate only, without RR intervals. `participants_wide.csv` has `RR_Available`. If it is False, HRV (RMSSD) is unavailable and only heart rate can be analysed.

## Each session

1. Put the hBand on the participant's wrist and switch Bluetooth on. Start Gazepoint Control and calibrate the participant.
2. `bash study/start-all.sh` (Windows: `powershell -ExecutionPolicy Bypass -File study\start-all.ps1`), then open http://localhost:5180 (the runner checks that all three sites respond).
3. Enter the Participant ID and click **Start session**. The ID must be in the list, and a second session with the same ID is refused.
4. **Phase 0.** Confirm consent, **Start heart-rate band** (wait for a bpm reading), then **Start eye tracker**. This records the raw gaze file and starts a fresh pupil baseline. The rest period cannot start until both are running or explicitly skipped. Run **60 s rest**, then **60 s arithmetic**. The runner stores the participant's load reference.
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
| Raw heart rate / RR (epoch ms) | `heartrate/raw/<pid>_<start>.csv` |

`study/sessions/`, `study/analysis/output/`, `eyetracker/raw/` and `heartrate/raw/` are git-ignored so participant data is not pushed to GitHub. `database/event_logs.jsonl` is still tracked in all three repos; untrack it (`git rm --cached`) before real data collection if the repos are public.

## Analysis

```bash
python3 study/analysis/build_exposures.py   # → study/analysis/output/exposures.csv, participants_wide.csv
python3 study/analysis/analyze.py           # primary ANCOVA + H1/H3 + literature-based exploratory checks
python3 study/analysis/export_gaze_windows.py  # labelled gaze time-series windows for a load classifier
Rscript study/analysis/robustness_glmer.R   # mixed logistic robustness check
```

## Clocks

Everything runs on one computer, so the browsers (`Date.now()`), the runner (Node), the eye tracker and the heart-rate recorder (both Python `time.time()`) share the system clock. The runner measures each recorder's offset at every marker (`device_markers.eye.offset_ms`, `device_markers.hr.offset_ms`), and every site event carries both `epoch_ms` (browser) and `server_epoch_ms`. The analysis applies each device's median offset to its timestamps. If you move the eye tracker to a second computer, this no longer holds: sync the clocks (NTP) and check the offsets in the pilot.
