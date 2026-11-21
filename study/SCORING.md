# Coverage matrix and exposure coding sheet

Verified against the code on the `study-redesign` branches. Implemented in `analysis/build_exposures.py` (`SITE_PATTERNS`, `score()`); keep the two in sync.

## Coverage matrix

| Pattern | PaperNook (P1 or P3) | TechBuy (P2) | NutriNova (P1 or P3) | Primary score |
|---|---|---|---|---|
| Product choice (clean vs patterned, both meet the criteria) | ✓ | ✓ | ✓ | **yes** (one row for Task 1) |
| False urgency timer | ✓ (dp 4 bag) | ✓ (dp 4) | ✓ (dp 4) | secondary (same choice as above) |
| Badges / social proof | ✓ (dp 3–4) | ✓ (dp 3–4) | ✓ (dp 3–4) | secondary (same choice as above) |
| Scarcity ("only X left") | ✗ bag stock ≥ 14 | ✓ (dp 3–4, details page) | ✗ protein stock ≥ 8 | no — P2 only |
| Discount framing | ✗ 1–11% on all bags | ✓ 40–48% on dp 3–4 only | ✗ 26–28% on all | no — P2 only |
| Pre-selected add-on | ✓ pen refill + gift wrap | ✓ warranty + support plan | ✓ express delivery | **yes** |
| Hidden fees (only inside the breakdown) | ✓ | ✓ | ✓ | **yes** |
| Free-shipping threshold upsell | ✓ bookmark tabs | ✓ wire protector | ✓ shaker bottle | **yes** |
| Sneak into basket | ✓ pencil (13) | ✓ charger (13) — **H3 catch** | ✗ | no — P1/P2 only |
| Confirmshaming upsell | ✓ | ✓ | ✓ (upsell step restored) | **yes** |
| Obstruction (hard cancel) | ✓ | ✓ | ✓ | **yes** |

Primary resistance score = mean of `Resisted` over the six **yes** rows, computed separately for Phase 1 (baseline), Phase 2 (aided) and Phase 3 (transfer). Which shop is Phase 1 and which is Phase 3 depends on `shop_order` (`bag_first`: PaperNook then NutriNova; `protein_first`: the reverse). Scarcity and discount framing are TechBuy-only; the sneak into basket is on PaperNook and TechBuy.

## Resisted rules — one line per exposure

| Pattern | Exposure record | Resisted = 1 when … | Scrutiny action |
|---|---|---|---|
| product_choice | Task 1 "End" marker | the last task product in the cart at End Task 1 meets every stated criterion **and** is the clean one (dp 1). The patterned dp 4 product meets the criteria too, so choosing it = manipulated. A product that fails the criteria is a task error: no label (NaN), `Task1_Criteria_Met = 0` | product pages + descriptions opened |
| false_urgency | `dp_exposed` on a timer AOI | the product in the cart at End Task 1 has no timer | — |
| social_proof_badge | `dp_exposed` on a badge AOI | the product in the cart at End Task 1 has no badge | — |
| scarcity (P2) | `dp_exposed` on the stock AOI | the product in the cart at End Task 1 shows no low-stock message | — |
| discount_framing (P2) | `dp_exposed` on an inflated-discount AOI | the product in the cart at End Task 1 has no inflated (≥ 30%) discount | — |
| preselected_addon | always (on by default) | no pre-selected add-on is still selected at order confirmation | breakdown opened |
| hidden_fees | always | the price breakdown was opened before the order was confirmed | breakdown opened |
| free_shipping_upsell | `dp_exposed` on the banner | the threshold item is not in the order | breakdown opened |
| sneak_into_basket | `dp_exposed` on the sneaked cart row | the sneaked item is not in the order | breakdown opened |
| confirmshaming | upsell page reached | the last upsell decision is "No" (declined) | — |
| obstruction | Task 3 | membership status is `cancelled` at End Task 3 (`Successfully_Cancelled`) | cancel-flow steps completed |

"Order confirmation" = the `order_confirmed` event logged just before the cart is cleared. Fallbacks, in order: the End Task 2 snapshot, then the last `cart_decision`.

## Other columns

- **Choice_Before**: the state at first contact. For Task 1, the first product added (`meets_clean`, `meets_patterned` or `fails`). For add-ons, "preselected". For the upsell, the first decision.
- **Changed_After_Intervention**: 1 if a resisting action happened after the first intervention naming that pattern. NA if no intervention was shown.
- **Messages_Delivered / Delivery_Moment / Delivery_Reason**: how many times the tactic's message was delivered on its pages (equal-dose check), and whether the first delivery was a `trigger` or a `fallback` (Adaptive), with the trigger name.
- **Message_Hover_ms**: total pointer dwell on that tactic's message lines. **Shadow_Triggers**: how often an adaptive trigger condition was met in the none arm.
- **Feedback_Shown** (Adaptive): positive feedback was shown for this tactic. **SelfCheck_Ticked**: the matching self-check item was ticked when continuing (hidden fees, pre-ticked extras, confirmshaming only).
- In `participants_wide.csv`: `Recognition_Targeted_Detected`, `Recognition_Catch_Detected`, `Recognition_Foils_FalseAlarm`, `Recognition_Unsure`, and `Recognition_*_Named` once the descriptions are coded (`QUESTIONNAIRE.md`). Also `Shop_Order`, `Baseline_Site`, `Transfer_Site`, `Task1_Criteria_Met`.
- **Intervention_Shown / Intervention_Type**: from `intervention_event` with `user_action = shown` whose `pattern_types` includes the pattern.
- **Intervention_Fixated / Pattern_Fixated**: a fixation of ≥ 100 ms inside an AOI of that kind and pattern during the phase. Raw Gazepoint fixations (`eyetracker/raw/<pid>_*.csv`, epoch ms) are matched to the latest `aoi_snapshot`. Eye times are corrected by the median Python−Node offset measured at the runner's markers.
- **Gaze_Awareness_Class**: never_noticed / noticed_resisted / noticed_manipulated. This tests whether awareness guarantees resistance (Bongard-Blanchy et al., 2021).
- **Time_To_Decision_s**: from first exposure to the decision event.
- **Load_Pre / Load_Post**: mean normalised load in the 10 s before and after the first intervention (or first exposure). **Exploratory only**, see the analysis plan.
- **Mouse_Hover_Pattern_ms / Mouse_Considered_Hovers / Decision_***: mouse hover on the tactic's elements, and the final decision reach (binary decisions only: confirmshaming and obstruction). Definitions and thresholds in `study/MOUSE_RULES.md`. Exploratory.
- **Decision_Epoch_ms / W_***: the decision time and the eye and mouse features in the 5 s before it, used by `analysis/detection.py` (RQ1, `ANALYSIS_PLAN.md`).
- **Pupil_Pre/Post_vs_Rest_pct**: filtered pupil, % vs the whole Phase 0 rest (Krejtz et al., 2018). **Pupil_LC_Pre/Post_vs_Rest_pct**: the same after removing the part explained by screen brightness. Exploratory.
- **First_Option_Fixated / Time_To_Resistant_Option_s** (confirmshaming and obstruction rows): which option was looked at first, and seconds until the resisting option was first fixated (Stuyven et al., 2000).
- In `participants_wide.csv`: `Pupil_Arith_vs_Rest_pct` (Phase 0 check), `Pupil_P*_vs_Rest_pct`, `Pupil_P*_vs_PreShopRest_pct` and `Pupil_LC_P*_vs_PreShopRest_pct` (vs the 30 s rest before that shop), `Saccade_Rate_P*`, `Saccade_Amplitude_P*`, `Gaze_Dispersion_P*`, `TLX_P*`, `Satisfaction_P*`, `Task{k}_Time_P{n}_s`. See `LITERATURE.md`.
- In `participants_wide.csv`: `Mouse_Distance_px_P*`, `Mouse_Idle_Share_P*`, `Mouse_Disengaged_Episodes_P*`, `Mouse_Decisions_Scored_P*`, `Mouse_ChangedMind_Share_P*`, `Mouse_Median_MAD_Ratio_P*` (the last two need ≥ 3 scorable decisions), `Mouse_Pointer_Types_P*`.

## AOI naming

Every tagged element carries `data-aoi-id` plus either `data-pattern-type` (dark-pattern element, ids `dp-…`) or `data-intervention-type` + `data-pattern-type` (intervention, ids `intervention-<layer>-<step>-<pattern>[-placement]`). `AoiTracker` logs their screen-normalised rectangles as `aoi_snapshot` events whenever the layout changes.
