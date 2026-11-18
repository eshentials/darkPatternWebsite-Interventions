# Analysis plan (freeze before the first real participant)

Freeze this file, the commit hash of all three `study-redesign` branches, and `randomization.csv` (with its seed) at the end of the pilot week, before data collection starts.

## Data

- Master dataset: `exposures.csv`, one row per participant × phase × pattern, built by `analysis/build_exposures.py`.
- Participant table: `participants_wide.csv`, with `Baseline_Score` (P1), `Aided_Score` (P2), `Transfer_Score` (P3) = the mean of `Resisted` over the six primary patterns (`SCORING.md`), plus per-pattern columns and `Catch_Resisted`.

## Primary analysis (H2)

ANCOVA: `Transfer_Score ~ Arm + Baseline_Score`. Planned contrast: **Adaptive − Static**, two-sided.

Report the adjusted mean difference and *d* (pooled within-arm SD of `Transfer_Score`), each with a 95% CI. With this sample size, interpret effect sizes and intervals rather than leaning on the p-value. Script: `analysis/analyze.py`.

## Secondary

The study runs two arms (Static, Adaptive; 21 each). Contrasts against a no-help arm are not available.

- **H1 (manipulation check, descriptive).** Phase 2 vs Phase 1 resistance within each arm, and Adaptive − Static on `Aided_Score` adjusted for `Baseline_Score`.
- **H3 (complacency, exploratory).** Catch-pattern resistance in P2 (`Catch_Resisted`), Adaptive vs Static, with difference and 95% CI.
- **Knowledge.** Phase 4 recognition test: `Recognition_Targeted` (share of 10 tactic snippets from unseen shops named correctly), Adaptive vs Static (Mann-Whitney, with difference). Also report `Recognition_Catch` (the sneaked-item snippet) and `Recognition_Foils` (honest designs correctly called "not a trick", a check on guessing).
- **Dose check (must hold).** Mean `Messages_Delivered` per targeted tactic in Phase 2 is equal across arms. Report the adaptive split of `Delivery_Moment` (trigger vs fallback). If most adaptive messages are fallbacks, Adaptive is close to "Static, a little later", which weakens the contrast; say so.

## Robustness

Mixed logistic regression on the P3 primary exposures: `Resisted ~ Arm + Baseline_c + (1|Participant) + (1|Pattern)` (`analysis/robustness_glmer.R`).

## Exploratory (label as such)

- Baseline × Arm moderation of Adaptive − Static.
- Gaze: share of exposures that were never noticed, noticed and resisted, or noticed but still manipulated, by arm and phase.
- Self-reported meets-criteria vs the objective check on Task 1.
- Cognitive load before and after interventions. Three caveats apply:
  - Pupil size reacts to screen brightness. Intervention UI is matched in style, but treat any change after a prompt as exploratory.
  - Adaptive prompts fire *because* load was low, so part of any rise afterwards is regression to the mean. Do not compare that change with the static arm as if it were clean. The fairer comparison uses the shadow triggers: load around moments when the same condition was met in the static and none arms.
  - Each person's 0 and 1 reference points come from Phase 0. Sessions where the reference is unusable fall back to raw scores and are flagged with `Load_Reference_Usable = False`.
- Trust, intrusiveness, autonomy and NASA-TLX by arm.
- Message engagement: `Message_Hover_ms` per tactic, dismissals, and self-check ticks (`SelfCheck_Ticked`) against what the cart actually shows (ticking "I opened the full total" without having opened it).
- Positive feedback: whether receiving it in Phase 2 (`Feedback_Shown`) predicts resisting the same tactic in Phase 3.
- Mouse tracking (`study/MOUSE_RULES.md`). Per tactic: `Decision_Trajectory_Class`, `Decision_MAD_Ratio`, `Decision_Competitor_ms`, `Mouse_Hover_Pattern_ms`. Per phase: `Mouse_ChangedMind_Share_P*`, `Mouse_Median_MAD_Ratio_P*`, `Mouse_Idle_Share_P*`. Tests: (a) Resisted × trajectory class (hidden conflict on manipulated trials); (b) Phase 2 MAD ratio by arm (mixed model with participant random intercept); (c) Phase 1 → 3 change in changed-mind share by arm (transfer). The mouse does not feed the adaptive engine apart from the 400 ms hover trigger already in the design, so all of these are clean outcomes.

## Sample size

Eye tracking means in-lab sessions, so expect roughly 45–75 participants. These figures assume baseline and transfer correlate at about 0.5 (ANCOVA removes about 25% of the error variance), with 80% power and two-sided α = .05:

| n per arm | Detectable d (Adaptive vs Static) |
|---|---|
| 20 | ≈ 0.8 |
| 30 | ≈ 0.65 |

This study uses two arms with 21 per arm (detectable d ≈ 0.78), the fallback chosen because about 60 participants were not feasible.

## Exclusions (decide now)

- Session not completed through Phase 3. Exclude from the primary analysis and report the count.
- Eye-tracker data lost. Keep the participant for the behavioural analyses and drop them from gaze and load analyses.
- Trackpad, touch or pen used, or fewer than 3 scorable decision reaches in a phase. Drop that phase from the mouse analyses only (R6).
- Participant ran in DEV mode (no Participant ID on events): not analysable.
- Suspicion. Do **not** exclude on the suspicion probe for the primary analysis (it is post-treatment). Report a sensitivity analysis without participants who guessed the purpose.

## Pilot (week 2, 4–5 people with PILOT IDs)

Check:
- Every log field fills: `task_marker` snapshots, `order_confirmed`, `membership_status_update`, `aoi_snapshot`, the eye raw file, and the `mouse_*` events (hover, decision, idle, window) on all three shops.
- Check the share of `mouse_decision` events that are `scorable`. If most key decisions are unscorable (reach < 50 px), revisit the R3 thresholds before collecting real data.
- Clock offsets in `session_log.jsonl` (`eye_marker.offset_ms`) stay within a few ms.
- **Adaptive fire rates per task.** Count `intervention_event` with `intervention_layer = adaptive`: `shown` split by `delivery` (trigger vs fallback), `suppressed_*` and `shadow_trigger`. If almost everything arrives as a fallback, Adaptive differs from Static only by a short delay. Adjust the hover time, cooldown or load thresholds *before* freezing this plan.
- **Equal dose.** `Messages_Delivered` per tactic matches across the pilot arms.
- **Recognition test** takes under 4 minutes and nobody finds it confusing.

## Citation check

Earlier notes cite a "Bongard-Wilfert perceived-manipulation scale". No such scale could be traced. It is probably a garbled reference to Bongard-Blanchy et al. (2021, DIS), a survey study, not a validated scale. The Phase 4 questionnaire does not use it. Verify the reference before citing anything under that name.
