# Analysis plan (freeze before the first real participant)

Freeze this file, the commit hash of all three repos, and `randomization.csv` (with its seed) after the pilot, before data collection starts. Updated 18 Nov 2026 for the none vs Adaptive design, the balanced shop order, the matched Task 1 products and the RQ1 detection analysis.

## Design in one paragraph

Two arms, **none** (no messages) and **Adaptive**, randomised in blocks that also balance the **shop order** within each arm (`randomization.csv`: P003–P030, 7 per arm × order; seed in the file). TechBuy (the only shop with messages) is always Phase 2. PaperNook and NutriNova swap between Phase 1 (baseline) and Phase 3 (transfer): `bag_first` or `protein_first`. Target n = 25; the list has 28 IDs so that whole blocks stay balanced.

## Data

- `exposures.csv` (`analysis/build_exposures.py`): one row per participant × phase × pattern, with `Site` and `Shop_Order`.
- `participants_wide.csv`: `Baseline_Score` (Phase 1), `Aided_Score` (Phase 2), `Transfer_Score` (Phase 3) = the mean of `Resisted` over the six primary patterns (`SCORING.md`), plus `Shop_Order`, `Baseline_Site`, `Transfer_Site`, per-pattern columns and `Catch_Resisted`.
- **Task 1 (product choice).** Each shop has two products that meet the task criteria and are equal in price and rating; one of them carries the Task 1 dark patterns (timer, badge, and on TechBuy low stock and an inflated discount). Resisted = the clean criteria-meeting product. A product that misses the criteria is a task error (`Task1_Criteria_Met = 0`) and gets no Resisted label.

## RQ1 (primary): detecting that someone is falling for a dark pattern

| | |
|---|---|
| Unit | One exposure: a scored decision on a dark pattern, Phases 1–3, all arms |
| Label | Manipulated = 1 − Resisted (rows without a label are dropped) |
| Window | The 5 s before the decision event (`Decision_Epoch_ms`). Nothing after the decision is used |
| Eye features | Fixation time on the pattern's AOIs and on the message AOIs, number of fixations on the pattern, all fixations and their mean duration, fixation time on the resisting and the manipulative option (binary decisions only), pupil change vs the rest before that shop, luminance-corrected when the screen-brightness file exists. AOIs widened by about 1° |
| Mouse features | Hover time and "considered" hovers (≥ 400 ms) on the pattern in the window, hover count; on binary decisions the final reach's MAD ratio, x-flips and time over the other option |
| Behaviour features | Pattern type, phase, log time from first exposure to decision, scrutiny action (`SCORING.md`) |
| Models | Regularised logistic regression (L2, C = 1, standardised features). **B** behaviour only; **M** B + mouse; **E** B + eye; **EM** B + eye + mouse |
| Validation | Leave-one-participant-out. Scaling and imputation are fitted on the training participants only (record-wise splits inflate accuracy; Saeb et al., 2017) |
| **Primary test** | AUC(EM) − AUC(B), with a 95% participant-cluster bootstrap CI (2,000 draws). Human markers add value if the CI lies above 0 |
| Secondary | AUC(EM) − AUC(M): does the eye add to the mouse? AUC of every model with 95% CI; Brier score and calibration slope; per-participant AUC (median and range, participants with both outcomes); a within-participant label-permutation test (1,000) for the chance level of EM |
| Missing gaze | Imputed with the training mean plus a missing indicator, so sessions without gaze stay in B and M. Report the share of rows with gaze |
| Script | `analysis/detection.py` (tested on simulated data; run unchanged on the real data) |

With about 25 participants × 18 labelled exposures, the CI on ΔAUC will be wide. Report it as an estimate, not a yes/no.

## RQ2 primary (H2): does help transfer?

ANCOVA `Transfer_Score ~ Arm + Baseline_Score + Shop_Order`. Planned contrast **Adaptive − none**, two-sided. Report the adjusted mean difference and *d* (pooled within-arm SD of `Transfer_Score`), each with a 95% CI. Script: `analysis/analyze.py`. With 12–13 per arm only very large effects (d ≈ 1.2) are reliably detectable, so read this as a pilot-scale estimate.

## Secondary

- **H1 (manipulation check).** Adaptive − none on `Aided_Score`, same model.
- **H3 (complacency).** Catch-pattern resistance on TechBuy (`Catch_Resisted`), Adaptive − none, difference with 95% CI and a one-sided Fisher test.
- **Knowledge.** Recognition test (`QUESTIONNAIRE.md`): `Recognition_Targeted_Detected` (trick snippets judged "yes"), `Recognition_Foils_FalseAlarm` (honest snippets judged "yes"), and, once the free-text descriptions are coded blind to arm, `Recognition_Targeted_Named`. Adaptive vs none, difference with 95% CI.
- **Shop order.** Report Transfer and Baseline scores by shop, and the order effect from the ANCOVA.

## Robustness

Mixed logistic regression on the Phase 3 primary exposures: `Resisted ~ Arm + Baseline_c + Shop_Order + (1|Participant) + (1|Pattern)` (`analysis/robustness_glmer.R`).

## Exploratory (label as such)

- Baseline × Arm moderation.
- Gaze: never noticed / noticed and resisted / noticed but manipulated, by arm and phase (Bongard-Blanchy et al., 2021).
- Cognitive load before and after messages. Pupil size reacts to light far more than to load: use the luminance-corrected columns (`Pupil_LC_*`), and the rest before each shop as baseline (`Pupil_P*_vs_PreShopRest_pct`). Adaptive prompts fire *because* load was low, so part of any rise afterwards is regression to the mean; compare with the shadow triggers in the none arm.
- Mouse (`MOUSE_RULES.md`): reach-trajectory measures only on the binary decisions (upsell yes/no, pause vs cancel), with raw values next to the classes. They come from two-choice laboratory tasks and are not validated for free browsing.
- Trust, intrusiveness, autonomy and NASA-TLX by arm. Pre-questionnaire answers (glasses, shopping frequency, prior purchases) and prior knowledge of dark patterns as moderators.

## Sample size

Target 25 participants (decided 18 Nov 2026), 12–13 per arm. With baseline–transfer correlation about 0.5 and α = .05, 80% power needs d ≈ 1.2. Report effects with confidence intervals. Before data collection, write down the smallest effect of interest (Lakens, 2022) so the result can be read against it.

## Exclusions (decide now)

Run `analysis/qc_session.py <PID>` after every session; it applies these rules and writes `qc.md`.

- Session not completed through Phase 3 (Tasks 1–3 on all three shops): exclude from the primary analyses, report the count.
- Pupil validity < 60% in a phase, or calibration error above the threshold: drop that phase from gaze and pupil analyses; keep the behaviour.
- Eye tracker skipped: keep for the behavioural analyses (and for models B and M), drop from gaze and pupil.
- Code not frozen during the session, or a pilot ID: pilot only.
- Trackpad, touch or pen: drop that phase from the mouse analyses.
- Suspicion probe: do **not** exclude (it is post-treatment). Report a sensitivity analysis without participants who guessed the purpose.

## Pilot (PILOT01–PILOT08, run at least 2–4)

- Every log field fills on all three shops, including `task_marker` snapshots, `order_confirmed`, `aoi_snapshot`, the raw gaze file, the luminance file and the `mouse_*` events.
- QC passes; pupil validity ≥ 80% at rest; calibration error ≤ 50 px.
- Adaptive fire rates per task (trigger vs fallback). If almost everything arrives as a fallback, adjust the thresholds before freezing.
- The gaze trigger fires only in full screen; check the smallest AOI's size in degrees.
- Both Task 1 matched products are chosen by somebody; if nobody ever picks the patterned one, the label has no variance.
- The pre-questionnaire, the recognition test and the rest screens take the expected time.

## Citations checked (18 Nov 2026)

- "Bongard-Wilfert perceived-manipulation scale": not found. The closest real source is Bongard-Blanchy et al. (2021), *"I am definitely manipulated, even when I am aware of it. It's ridiculous!" Dark patterns from the end-user perspective*, DIS '21, a survey study, not a validated scale. Do not cite a scale under that name.
- Array 29 (2026), 100669: real. Wibiarna, Fikri, Aliza, Nugraha, Alfarizi, Setiawan, Suhari & Kusrohmaniah, *Cognitive load classification during online shopping using deep learning on time series eye movement indices*, Array 29, 100669, doi:10.1016/j.array.2025.100669. Details taken from the publisher record and a university press release; check the year and figures against the PDF before citing.
