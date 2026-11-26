# Literature built into the study

Four papers inform how cognitive load and gaze are measured. Each section covers what the paper found, where it is used, and what was deliberately not adopted.

---

## 1. Stuyven et al. (2000), *The effect of cognitive load on saccadic eye movements.* Acta Psychologica 104(1), 69–85

**Finding.** Under an executive secondary task, saccades get slower (longer latency) and harder to control. Antisaccades, which require inhibiting the automatic "look at the target" response, suffer most. Prosaccades are affected too.

**Why it matters here.** Resisting a dark pattern is an inhibition problem. The design makes one response prepotent (the big "Yes, add membership" or "Pause my account instead" button), and resisting means overriding it. Under load, that override should fail more often.

**Where it is used**

| What | Where |
|---|---|
| Both buttons of each binary dark-pattern decision are tagged with `data-option-role="manipulative"` or `"resistant"` (membership upsell and retention page, all three sites) | `src/pages/Subscription.jsx`, `src/pages/MembershipDataRetention.jsx`; `collectAois()` in `src/lib/study.js` |
| Per decision: which option the eyes reached first (`First_Option_Fixated`), and seconds from the page appearing until the resisting option was first looked at (`Time_To_Resistant_Option_s`). This is the free-viewing analogue of antisaccade cost | `analysis/build_exposures.py` → `first_option_look()` |
| Saccade rate and mean saccade amplitude per 5 s window (logged only) and per phase | `eyetracker/eyetracker.py` → `process_window()`; `Saccade_Rate_P*`, `Saccade_Amplitude_P*` |
| Exploratory test: is the pushed option looked at first more often, and does that differ by arm at transfer? | `analysis/analyze.py` → `exploratory_literature()` |

**Not adopted.** True saccade latency needs a controlled stimulus onset, which free browsing doesn't have. "Time to first look at the resisting option" is the closest valid measure.

---

## 2. Krejtz et al. (2018), *Eye tracking cognitive load using pupil diameter and microsaccades with fixed gaze.* PLoS ONE 13(9), e0203629

**Finding.**
- Mental arithmetic (counting backwards by 17 vs forwards by 2) raised pupil diameter and microsaccade magnitude.
- A pupil baseline taken from a **whole neutral (control) period** discriminated load better than a 2-second pre-trial baseline (η² .16 vs .07).
- Pupil data should be low-pass (Butterworth) filtered before the baseline is subtracted.
- Microsaccades were the most robust index, because they are not affected by screen brightness, but they need **≥ 300 Hz** tracking.

**Where it is used**

| What | Where |
|---|---|
| Phase 0 is the same paradigm: a neutral rest period, then counting backwards. The step is now **17**, their high-load condition, for a stronger high-load anchor | `session-runner/server.mjs` → `PHASE0.arithmeticStep`; runner UI |
| Per-person load reference: the live load score is rescaled so that rest = 0 and arithmetic = 1 before the adaptive thresholds apply | `load_reference.json`; `InterventionContext.jsx` → `normaliseLoad()` |
| Offline pupil measure: raw GP3 pupil, invalid samples removed, short gaps interpolated, 2nd-order Butterworth low-pass (4 Hz, zero-phase), then expressed as % change from the **whole Phase 0 rest mean** | `build_exposures.py` → `load_pupil()`; `Pupil_Pre/Post_vs_Rest_pct`, `Pupil_P*_vs_Rest_pct` |
| Phase 0 manipulation check: pupil during arithmetic must exceed rest, otherwise that person's load reference is weak | `Pupil_Arith_vs_Rest_pct`; `analyze.py` |

**Not adopted.**
- **Microsaccades.** The GP3 samples at 60 Hz (the GP3 HD at 150 Hz), below the ≥ 300 Hz needed. This is why every pupil-based result stays exploratory: pupil size also reacts to brightness (see `ANALYSIS_PLAN.md`).
- **The live tracker's own pupil baseline** is still the first 30 s of rest, not the whole period. The remaining 30 s supply the "rest" reference windows the normalisation needs. The offline pupil measure uses the whole rest period, as Krejtz recommends.

---

## 3. Schmutz, Heinz, Métrailler & Opwis (2009), *Cognitive Load in eCommerce Applications — Measurement and Effects on User Satisfaction.* Advances in Human-Computer Interaction, 121494

**Finding.**
- Participants searched for books in four online bookstores.
- Raw NASA-TLX ratings **differed between shops**, and correlated **positively with task completion time** and **negatively with satisfaction**.
- A secondary-task measure (spotting a letter that changes colour at the screen edge) was insensitive: its reaction times did not differ between shops.

**Where it is used**

| What | Where |
|---|---|
| Raw NASA-TLX (6 subscales, 5-point Likert 1–5; the original uses 0–100) **after each site** rather than once at the end, plus "Overall, how satisfied are you with shopping on [site]?" (1–7) | Runner: `collectSiteRatings()` in `public/app.js`; saved to `sessions/<pid>/site_ratings.json` |
| Task completion times per site and task, from the Start/End Task markers | `build_exposures.py` → `task_times()`; `Task{k}_Time_P{n}_s` |
| Exploratory replication: TLX by site, TLX vs time (+), TLX vs satisfaction (−) | `analyze.py` → `exploratory_literature()` |
| In this design the TLX also checks whether Adaptive feels more demanding than none (`TLX_P2` by arm) | `participants_wide.csv` |

**Not adopted.** A dual-task measure. Schmutz et al. found it insensitive. Here it would also compete for exactly the visual checking and attention the study measures, and add gaze to the screen edge that would contaminate the AOI analysis.

---

## 4. *Cognitive load classification during online shopping using deep learning on time series eye movement indices.* Array 29 (2026), 100669

Wibiarna, Fikri, Aliza, Nugraha, Alfarizi, Setiawan, Suhari & Kusrohmaniah. doi:10.1016/j.array.2025.100669. Checked 18 Nov 2026 against the publisher record and a university press release (the full text could not be opened); check the year and figures against the PDF before citing.

**Finding.**
- Raw eye-movement data recorded during online shopping, treated as time series, classified low vs high load with high accuracy. The best model was an attention-LSTM fully convolutional network (ALSTM-FCN), at about 97.7% accuracy.
- The classifications agreed with NASA-TLX.
- The low/high difference was **mainly spatial**, not temporal.
- No proprietary software or extra body-worn sensors were needed.

**Where it is used**

| What | Where |
|---|---|
| Spatial gaze measure: gaze dispersion (spread of fixation positions) per 5 s window (logged only) and per phase | `eyetracker.py`; `Gaze_Dispersion_P*` |
| Labelled training data for such a classifier: raw gaze x/y, pupil and fixation duration resampled to fixed 5 s windows. Labels are Phase 0 rest = low and arithmetic = high (clean, within-person), plus each site's TLX above or below that person's median | `analysis/export_gaze_windows.py` → `output/gaze_windows.npz` |

**Not adopted.** A learned classifier in the **live** adaptive engine. It would need training data from this exact setup first, and it would change the manipulation after the analysis plan is frozen. Use the export to (a) check offline whether the pre-registered pupil-based load index agrees with a learned classifier, and (b) justify a classifier-driven adaptive arm in a follow-up study.

---

## How cognitive load is calculated now

1. **Baseline.** The first 30 s of the Phase 0 rest. `eyetracker.py` stores the mean pupil diameter (valid samples, both eyes), mean fixation duration and blink rate.
2. **Every 5 s window**, three components are computed and clipped to 0–1:
   - pupil change vs baseline ÷ 30%;
   - fixation-duration increase ÷ 50%;
   - blink-rate decrease ÷ 40% (fewer blinks = more effort).
3. **Score** = 0.60 × pupil + 0.25 × fixation + 0.15 × blink, from 0 to 1. The tracker labels it High above 0.7, Moderate above 0.4, otherwise Low.
4. **Per-person rescaling** (TechBuy only):
   - rest = mean score over the last 30 s of rest;
   - arithmetic = mean score over the 60 s arithmetic;
   - normalised = (score − rest) / (arithmetic − rest).
   - If arithmetic is not at least 0.05 above rest, the raw score is used and every window is flagged `load_reference_missing`.
5. **Delivery.** `eyetracker.py` → `eye_data.json` → TechBuy server `/api/eye/status` → `EyeTrackingContext` (polls every 3 s) → `InterventionContext.submitEyeSignal()`.

## How cognitive load triggers popups

Adaptive arm only. Thresholds are in `LOAD_RULE` in `src/data/interventionConfig.js`.

| Condition | Effect |
|---|---|
| Normalised load ≤ **0.30** for **2 consecutive windows** (~10 s) on a task page, with at least one dark-pattern element visible on screen | A low-load prompt appears: "You seem to be skimming this page." followed by the information text for the patterns currently visible. The counter resets. |
| Normalised load ≥ **0.65** | Every contingent prompt (low-load or behavioural) is suppressed and logged as `suppressed_high_load`. The person is already working hard, so no friction is added. |
| Moderate load | No load-driven action. Behavioural triggers work as normal. |
| Within 45 s of the last prompt for the same task step, or a prompt already visible | Suppressed and logged. |
| none arm | The same conditions are logged as `shadow_trigger`, with no popup, so fire rates can be compared across arms. |

Every window is logged as a `load_window` event with the raw score, the normalised score and the decision taken.

The weights and thresholds (0.60 / 0.25 / 0.15; 0.30 / 0.65) are design choices from the original build, not validated values. Check in the pilot that low-load prompts fire at all, and how often (see `ANALYSIS_PLAN.md`).
