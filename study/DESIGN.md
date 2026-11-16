# Study design

## Structure

Everyone does all three sites in the same order. Only Phase 2 differs between arms.

| Phase | Site (repo · port) | Interventions | Role | ~Time |
|---|---|---|---|---|
| 0 Setup | Session runner · 5180 | — | Consent, hBand on, eye-tracker calibration, 60 s rest (first 30 s = pupil baseline; whole rest = heart-rate baseline), 60 s mental arithmetic (count back by 17) → per-person load reference | 8 min |
| 1 Baseline | PaperNook / bags (`c2-darkpatterns` · 5181) | Off for everyone | Baseline susceptibility: covariate and moderator | 10 min |
| 2 Aided | TechBuy / laptops (`darkPatternWebsite-Interventions` · 5182) | None / Static / Adaptive, randomized | The manipulation | 12 min |
| 3 Transfer | NutriNova / protein (`c3-nodarkpatterns` · 5183) | Off for everyone | Primary outcome: independent resistance | 12 min |
| 4 Post | Session runner | — | Questionnaire, then debrief | 8 min |

Each site has the same three tasks: (1) choose a product against stated criteria, (2) cart → membership upsell → checkout, (3) cancel the membership.

The order is fixed, so the Phase 1 → Phase 3 change is not learning on its own (the sites differ). The comparison that matters is **between arms at Phase 3, adjusted for Phase 1**.

## Arms (defined by contingency, not dose)

Set by `ARM_LAYERS` in `src/data/interventionConfig.js`. The arm comes from `study/randomization.csv` via `/api/study/config`; the experimenter never sees or chooses it.

| Layer | None | Static | Adaptive |
|---|---|---|---|
| Static banners next to each targeted pattern | – | ✓ | ✓ |
| Highlight under the confirmshaming "No" button | – | ✓ | ✓ |
| 3-second review gate on "Proceed to checkout" and on the membership choice (fires on every click) | – | ✓ | ✓ |
| Contingent prompts (behaviour or live cognitive load) | – (logged as shadow triggers) | – (logged as shadow triggers) | ✓ |

**Message content is matched.** Every pattern has one information text (`PATTERN_INFO`). Static banners, the highlight, the gate and adaptive prompts all show that same text. An adaptive prompt adds only a "you just did X" sentence (`CONTINGENT_TRIGGERS`) and appears at a behaviour-dependent moment. Inside the review gate, an adaptive prompt shows only its sentence, because the gate already lists the information.

**All UI is visually identical**: same colours, size and type for every intervention box, and the gate overlay is light. This limits pupil changes driven by brightness. Adaptive prompts appear in a fixed tray at the bottom of the screen, so they never shift page content or the button under the cursor.

### Contingent triggers (adaptive arm)

| Step | Trigger | Patterns named |
|---|---|---|
| Product choice | Added a laptop to the cart without opening its details page | The patterns visible on that card |
| Product choice | 2 consecutive eye windows at normalised load ≤ 0.30 while pattern elements are on screen | Patterns currently on screen |
| Cart | Proceeded without opening the price breakdown | hidden fees, pre-selected add-ons |
| Cart | Opened the breakdown but kept the pre-added services | pre-selected add-ons |
| Upsell | Clicked "join" within 5 s | confirmshaming |
| Cancellation | Pointer rested ≥ 400 ms on a "Pause …" button | obstruction |
| Any | Low load (as above) | Patterns on screen |

Suppressed (and logged) when: within 45 s of the last prompt for the same step, normalised load ≥ 0.65, or a prompt is already visible. In the none and static arms the same conditions are logged as `shadow_trigger`, so fire rates can be compared across arms.

Load is normalised per participant: `(score − rest_mean) / (arith_mean − rest_mean)` from Phase 0 (`study/sessions/<pid>/load_reference.json`). If the reference is unusable (arithmetic not > rest + 0.05), the raw score is used and `load_reference_missing` is logged on every window.

### H3 catch pattern

**Sneak into basket** (the ChargePro charger, product 13, silently added to the TechBuy cart). No message in any arm mentions it, and no message is generic enough to cover it. There is no "review your cart" text anywhere. It is absent from Phase 3, so it does not enter the primary transfer score.

## Physiological recording

- **GP3 eye tracker:** gaze (did they see it?) and pupil-based load. Load is the only physiological signal the adaptive arm reacts to.
- **hBand heart-rate watch:** recorded for the whole session, identically in both arms, as an outcome measure (arousal and stress from urgency and shaming; HRV per phase). It deliberately does **not** feed the adaptive engine. Otherwise Adaptive and Static would differ in more than contingency on behaviour and load. The unused `telemetry_service/` (heart-rate-driven intervention states) stays disconnected for this study.

## Hypotheses

Framed as nudge vs boost (Hertwig & Grüne-Yanoff, 2017): a nudge changes behaviour while it is on screen, a boost builds skill that lasts once it is gone. Phase 3 is what tells them apart.

- **H1 (aided protection, manipulation check).** During Phase 2, Static and Adaptive resist more dark patterns than None.
- **H2 (transfer, primary, two-sided).** Adaptive and Static differ in Phase 3 resistance, controlling for Phase 1.
  - Feedback tied to one's own behaviour teaches → Adaptive > Static.
  - A system that watches you invites you to stop checking → Adaptive < Static.
- **H3 (complacency).** On the catch pattern, the aided arms resist less than None (Parasuraman & Manzey, 2010).
- **Exploratory.** Baseline susceptibility moderates the Adaptive − Static difference.

Call the system **adaptive**, not personalized: it reacts to live behaviour and load and keeps no stored profile. The baseline phase is a covariate, not an input to the engine.

## Decisions taken in the code (review these)

1. **TechBuy Task 1 wording.** It now says "a battery life of **at least** 15 hours". Under "above 15 hours" no laptop qualified. Now laptops 1 and 2 (dp 1–2) meet the criteria, and the dp 3–4 laptops fail on battery (and dp 4 on RAM too). Every site also asks on "End Task 1": *"Does the product in your cart meet all of the requirements?"* (yes / no / not sure).
2. **Bag task criteria.** The current `tasks.json` already states three criteria (≥ 2 compartments with a laptop section and a books/stationery section, plus a bottle holder). Only the Scholar Pro (dp 1) meets all three.
3. **NutriNova upsell restored.** Commit `9cca724` had routed the protein cart straight to checkout, so confirmshaming never appeared in Phase 3. `INCLUDE_UPSELL_STEP = true` in `c3-nodarkpatterns/src/pages/Cart.jsx` restores cart → upsell → checkout, as on the other two sites. Set it to `false` to undo.
4. **PaperNook (Phase 1) shows zero interventions.** `shouldShowIntervention` returned true whenever a text existed. It now returns false unless `VITE_C2_INTERVENTIONS=on`.
5. **Obstruction is present on all three sites.** The PaperNook Task 3 instructions (cancel the membership) match the site, which has the same terms → "pause" → retention-offer flow. The earlier review assumed it was upsell-only. What was missing was logging: the pause and delete buttons logged nothing on PaperNook or NutriNova. They now log `membership_status_update`.
6. **`Successfully_Cancelled` is kept.** It is the obstruction rule: Resisted = membership status `cancelled` at "End Task 3".
7. **Inactive C1 settings, documented and left unused:** the T1 temporal gate (no T1 gate was ever wired) and the T1 detail-read / T2 cart-dwell time thresholds (`TIME_THRESHOLDS.T1_inactive`, `T2_inactive`). The T2 "checkout without breakdown" trigger now fires regardless of dwell time.
8. **Bugs fixed along the way**
   - Eye windows with level "Low" were never forwarded to the engine, so the low-load prompt could never fire.
   - `sendAoiUpdate` was never called, so the live eye tracker had no AOIs.
   - The eye tracker reused the previous participant's pupil baseline (`eye_baseline.json`). The runner now starts it with `--fresh-baseline`.
   - Browser storage (cart, pre-selected add-on state, task progress) carried over between participants. Storage on each site is cleared when a new participant ID arrives.
   - All three servers had `DATABASE_PATH` hard-coded to `C:/Samyaka/...`. It now defaults to `../UnifiedDatabase.csv` (override with `UNIFIED_DB_PATH`).
   - The static Task 1 banner sat on the NovaBook card, which carries no dark patterns. Banners now sit next to the pattern they describe.

## Open items not changed in code

- **Per-task Microsoft Forms.** Each site still opens a Microsoft Form after every task, plus a Likert form after Task 3. If those forms ask about manipulation or dark patterns, they tip participants off during Phase 1, before the manipulation, and contaminate the transfer test. Check them; keep only neutral items or drop them in favour of the Phase 4 questionnaire.
- **Fees differ between pages.** On TechBuy and PaperNook, the final confirmation page uses ₹9.99 shipping + ₹2.50 handling, while the cart shows ₹30 shipping + ₹1.99 platform fee. Decide whether that is an intended drip-pricing pattern. If it is, add it to the coverage matrix.
- **Discount framing** only singles out the high-dark-pattern product on TechBuy. Bags show 1–11% and proteins 26–28% for every product. **Scarcity** never triggers on the bag or protein task products (stock ≥ 8). Both are therefore P2-only and reported separately.
- **Ethics.** If your institution requires approval for withholding the purpose and debriefing afterwards, file now. Fill in the placeholders in `session-runner/public/debrief.html`.
