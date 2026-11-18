# Study design

## Structure

Everyone does all three sites in the same order. Only Phase 2 differs between arms.

| Phase | Site (repo · port) | Interventions | Role | ~Time |
|---|---|---|---|---|
| 0 Setup | Session runner · 5180 | — | Consent, wired-mouse check, eye-tracker calibration, 60 s rest (first 30 s = pupil baseline), 60 s mental arithmetic (count back by 17) → per-person load reference | 8 min |
| 1 Baseline | PaperNook / bags (`c2-darkpatterns` · 5181) | Off for everyone | Baseline susceptibility: covariate and moderator | 10 min |
| 2 Aided | TechBuy / laptops (`darkPatternWebsite-Interventions` · 5182) | Static or Adaptive, randomized | The manipulation | 12 min |
| 3 Transfer | NutriNova / protein (`c3-nodarkpatterns` · 5183) | Off for everyone | Primary outcome: independent resistance | 12 min |
| 4 Post | Session runner | — | Questionnaire (incl. recognition test), then debrief | 8 min |

Each site has the same three tasks: (1) choose a product against stated criteria, (2) cart → membership upsell → checkout, (3) cancel the membership.

The order is fixed, so the Phase 1 → Phase 3 change is not learning on its own (the sites differ). The comparison that matters is **between arms at Phase 3, adjusted for Phase 1**.

## Arms: equal dose, different timing

The study runs two arms, **Static** and **Adaptive** (`randomization.csv`: P001–P042, 21 each, seed 69917951). The arm comes from that list via `/api/study/config`; the experimenter never sees or chooses it. A `none` mode still exists in the code for development and the pilot list.

Every tactic's message is delivered **once per task in both arms** (static: on the first page where the tactic appears; later pages show only its markers). Pilot PILOT03 showed per-page counting gave the static arm 1.44 messages per tactic vs 1 in adaptive. The arms differ only in *when* it appears and in the short opening sentence of an adaptive prompt (`src/data/interventionConfig.js`, `src/context/InterventionContext.jsx`).

| | Static | Adaptive |
|---|---|---|
| **When a tactic's message appears** | At page load, in a "Shopping Check" panel (listing, product page, order summary, under the guilt-trip "No", cancellation pages) | When the participant's behaviour or load triggers it, in a tray at the bottom of the screen. If nothing triggers it, just before the decision (**fallback**) |
| **Opening sentence** | None | "You haven't opened this laptop's details yet." / "You're about to continue without opening the full total." / "Before you decide —" (load trigger and fallback) |
| **Numbered markers on product pages** | Shown with the panel | Shown once that tactic has been delivered |
| **Self-check at "Proceed to Checkout" and on the membership choice** | ✓ | ✓ (also contains any fallback messages) |
| **Positive feedback after a resisting action** | – (logged as `shadow_feedback`) | ✓ |
| **Contingent triggers** | – (logged as `shadow_trigger`) | ✓ |

**Why equal dose.** Previously Adaptive received everything Static did *plus* extra prompts, so "Adaptive works better" could just mean "more messages". Now the count is the same, which isolates the claim being tested: messages tied to what the person just did, versus the same messages at a fixed time. The analysis checks this (`Messages_Delivered` per tactic by arm).

**Message content.** Each tactic has one message: a name, one line on how it works, and a rule of thumb that works on any shop (e.g. **Fake countdown.** Timers rush you so you compare less. *Ask: would I still pick this without the timer?*). The rules are meant to transfer to Phase 3 (a "boost"). No message, self-check item or feedback mentions items in the cart, so the catch pattern stays unaddressed.

**Self-check (replaces the 3-second wait).** Optional tick-boxes; Continue is never locked. Checkout: "I opened the full total", "Services: I kept only the ones I want". Membership: "I'm choosing what I want, not what the button wording suggests". Ticks are logged. Reflection instead of forced delay; the old wait was friction close to a dark pattern itself.

**Look.** Every message uses one white card with an indigo "Shopping Check" header (name set in `ASSISTANT_NAME`), visibly separate from the shop's blue and at the same brightness everywhere, because pupil size reacts to light. Adaptive prompts sit in a fixed bottom tray so nothing on the page moves.

### Adaptive triggers and fallbacks

| Page | Trigger (adaptive) | Fallback if no trigger fired |
|---|---|---|
| Product listing / product page | Pointer rests 400 ms on "Buy Now" before the details were opened; or added to cart without opening details; or low load | On the add-to-cart click: every tactic on the page not yet shown |
| Cart | Proceed without opening the full total; or opened it but kept the pre-added services; or low load | Inside the self-check |
| Membership upsell | Clicked "join" within 5 s; or low load | Inside the self-check |
| Cancellation (pause prompt, retention offer) | Pointer rests 400 ms on a "Pause" button; or low load | After 8 s on the page |

Low load = normalised load ≤ 0.30 for two 5-s windows with a tactic's element on screen. Triggers (not fallbacks) are suppressed and logged when load ≥ 0.65, within 45 s of the previous prompt for that step, or when every named tactic was already delivered. Load is normalised per participant: `(score − rest_mean) / (arith_mean − rest_mean)` from Phase 0; if the reference is unusable the raw score is used and flagged.

**Positive feedback (adaptive):** "Nice — you unticked the pre-added warranty.", "Good check — you opened the full total.", "You said no despite the guilt-trip wording.", "Done — you cancelled rather than paused." Each ends with that tactic's rule. Visible 8 s.

### H3 catch pattern

**Sneak into basket** (the ChargePro charger, product 13, silently added to the TechBuy cart). No message in any arm mentions it, and no message is generic enough to cover it. There is no "review your cart" text anywhere. It is absent from Phase 3, so it does not enter the primary transfer score.

## Physiological recording

- **GP3 eye tracker:** gaze (did they see it?) and pupil-based load. Load is the only physiological signal the adaptive arm reacts to.
- **Mouse tracking** (replaces the hBand heart-rate watch): recorded in all three shops, identically in both arms, as an outcome measure. It gives hover dwell on each tactic, the curvature and reversals of the final reach before every decision (`changed_mind` / `direct` …), idle time and disengagement. Rule base with every threshold: `study/MOUSE_RULES.md`. It does **not** add any trigger. The adaptive hover-before-click trigger (400 ms) was already in the design, and R2 reuses that value. The unused `telemetry_service/` (heart-rate-driven intervention states) stays disconnected.

## Hypotheses

Framed as nudge vs boost (Hertwig & Grüne-Yanoff, 2017): a nudge changes behaviour while it is on screen, a boost builds skill that lasts once it is gone. Phase 3 is what tells them apart.

- **H1 (aided protection, manipulation check).** Phase 2 resistance is higher than Phase 1 in both arms. With two arms there is no unaided group in Phase 2, so this is descriptive only.
- **H2 (transfer, primary, two-sided).** Adaptive and Static differ in Phase 3 resistance, controlling for Phase 1.
  - Feedback tied to one's own behaviour teaches → Adaptive > Static.
  - A system that watches you invites you to stop checking → Adaptive < Static.
- **H3 (complacency, exploratory with two arms).** On the catch pattern, the arm that relies more on the assistant resists less (Parasuraman & Manzey, 2010). Without a no-help arm this is a Static vs Adaptive comparison, not aided vs unaided.
- **Knowledge (secondary).** Adaptive and Static differ in naming tactics on unseen shops (Phase 4 recognition test).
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
