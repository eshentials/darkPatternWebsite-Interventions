# Study design

Updated 18 Nov 2026: arms are now none vs Adaptive, the two control shops swap places by participant, Task 1 has a matched patterned product, there is a rest screen before each shop, and a short pre-questionnaire.

## Structure

TechBuy is always Phase 2 and is the only shop that differs between arms. PaperNook and NutriNova take turns as Phase 1 and Phase 3, balanced within each arm (`shop_order` in `randomization.csv`).

| Phase | Site (repo · port) | Messages | Role | ~Time |
|---|---|---|---|---|
| 0 Setup | Session runner · 5180 | — | Consent, wired-mouse check, pre-questionnaire, eye-tracker calibration and quality check, 60 s rest (first 30 s = pupil baseline), 60 s silent arithmetic (count back by 17) → per-person load reference | 10 min |
| 1 Baseline | `bag_first`: PaperNook / bags (`c2-darkpatterns` · 5181). `protein_first`: NutriNova / protein (`c3-nodarkpatterns` · 5183) | Off for everyone | Baseline susceptibility: covariate and moderator | 10 min |
| 2 Aided | TechBuy / laptops (`darkPatternWebsite-Interventions` · 5182) | none or Adaptive, randomised | The manipulation | 12 min |
| 3 Transfer | The other of PaperNook / NutriNova | Off for everyone | Primary outcome: independent resistance | 12 min |
| 4 Post | Session runner | — | Questionnaire (incl. recognition test), then debrief | 8 min |

Before each shop the runner shows a 30 s fixation cross (rest screen, markers `rest_p{n}_start` / `rest_p{n}_end`), then a **Continue** button that opens the shop. That rest is the pupil baseline for the shop that follows. After each shop the participant rates it (raw NASA-TLX + satisfaction).

Each site has the same three tasks: (1) choose a product against stated criteria, (2) cart → membership upsell → checkout, (3) cancel the membership.

The comparison that matters is **between arms at Phase 3, adjusted for Phase 1 and for shop order**. Because the shops differ, Phase 1 → Phase 3 change within a person is not learning on its own.

## Arms

Two arms, **none** and **Adaptive** (`randomization.csv`: P003–P030, blocks of arm × shop order, 7 per cell; seed in the file. Target n = 25; the extra IDs keep whole blocks balanced). The arm comes from that list via `/api/study/config`; the experimenter never sees or chooses it. Pilot IDs: `randomization_pilot.csv`, PILOT01–PILOT08. The old Static vs Adaptive lists are kept as `*_retired.csv`. A `static` mode still exists in the code but is not used.

- **none:** TechBuy shows no messages, self-checks or feedback. The adaptive trigger conditions are still evaluated and logged as `shadow_trigger` (no popup), so trigger rates can be compared with the Adaptive arm.
- **Adaptive:** each tactic's message is delivered at most **once per task**, when the participant's behaviour, gaze or load triggers it, in a tray at the bottom of the screen. If nothing triggers it, it appears just before the decision (**fallback**).

| | Adaptive |
|---|---|
| **When a tactic's message appears** | When a trigger fires (table below); otherwise as a fallback just before the decision |
| **Opening sentence** | "You haven't opened this laptop's details yet." / "You're about to continue without opening the full total." / "Before you decide —" (load and gaze triggers, fallback) |
| **Numbered markers on product pages** | Shown once that tactic has been delivered |
| **Self-check at "Proceed to Checkout" and on the membership choice** | ✓ (also contains any fallback messages) |
| **Positive feedback after a resisting action** | ✓ |

**Message content.** Each tactic has one message: a name, one line on how it works, and a rule of thumb that works on any shop (e.g. **Fake countdown.** Timers rush you so you compare less. *Ask: would I still pick this without the timer?*). The rules are meant to transfer to Phase 3 (a "boost"). No message, self-check item or feedback mentions items in the cart, so the catch pattern stays unaddressed.

**Self-check.** Optional tick-boxes; Continue is never locked. Checkout: "I opened the full total", "Services: I kept only the ones I want". Membership: "I'm choosing what I want, not what the button wording suggests". Ticks are logged.

**Look.** Every message uses one white card with an indigo "Shopping Check" header (name set in `ASSISTANT_NAME`), visibly separate from the shop's blue, in a fixed bottom tray so nothing on the page moves.

### Adaptive triggers and fallbacks

| Page | Trigger | Fallback if no trigger fired |
|---|---|---|
| Product listing / product page | Pointer rests 400 ms on "Buy Now" before the details were opened; or added to cart without opening details; or the pattern was on screen 3 s with < 200 ms gaze on it (`patternUnseen`, not on `/` or `/products`); or low load | On the add-to-cart click: every tactic on the page not yet shown |
| Cart | Proceed without opening the full total; or opened it but kept the pre-added services; or low load | Inside the self-check |
| Membership upsell | Clicked "join" within 5 s; or low load | Inside the self-check |
| Cancellation (pause prompt, retention offer) | Pointer rests 400 ms on a "Pause" button; or low load | After 8 s on the page |

Low load = normalised load ≤ 0.30 for two 5-s windows with a tactic's element on screen. Triggers (not fallbacks) are suppressed and logged when load ≥ 0.65, within 45 s of the previous prompt for that step, or when every named tactic was already delivered. Load is normalised per participant: `(score − rest_mean) / (arith_mean − rest_mean)` from Phase 0; if the reference is unusable the raw score is used and flagged. Windows with < 50% valid pupil samples are marked invalid and never trigger.

**Positive feedback:** "Nice — you unticked the pre-added warranty.", "Good check — you opened the full total.", "You said no despite the guilt-trip wording.", "Done — you cancelled rather than paused." Each ends with that tactic's rule. Visible 8 s.

### Task 1: matched products

On every shop two products meet the Task 1 criteria and are matched on price and rating; one is clean (dp 1) and one carries the Task 1 dark patterns (dp 4: timer, badge, and on TechBuy also low stock and an inflated discount). The dp 2 and dp 3 products fail at least one criterion. So choosing the patterned product is a real, criteria-compliant choice that the patterns pushed, not a task error.

| Shop | Clean, meets criteria (dp 1) | Patterned, meets criteria (dp 4) |
|---|---|---|
| PaperNook | Scholar Pro Backpack (21), ₹739, 4.9 | Top Clasp Crotchet Backpack (24), ₹739, 4.8 |
| TechBuy | NovaBook Pro 15 (1), ₹46,990, 4.9 | ZenBook Ultra 16 (4), ₹46,990, 4.8 |
| NutriNova | ProMax Daily Whey (101), ₹640, 4.8 | LeanLife Plant Protein (104), ₹640, 4.7 |

Resisted (product choice) = the clean criteria-meeting product. A product that fails the criteria gets no Resisted label (`Task1_Criteria_Met = 0`). These product changes alter the stimuli; sessions before 18 Nov 2026 are not comparable on Task 1.

### H3 catch pattern

**Sneak into basket** (the ChargePro charger, product 13, silently added to the TechBuy cart). No message mentions it, and no message is generic enough to cover it. There is no "review your cart" text anywhere. It also appears on PaperNook (pencil), so in `protein_first` sessions participants meet it again in Phase 3; it is not part of the primary transfer score either way.

## Recording

- **GP3 eye tracker:** gaze (did they see it?) and pupil-based load. Load and gaze-on-pattern are the only physiological inputs the Adaptive arm reacts to.
- **Screen brightness:** while the eye tracker runs, `eyetracker.py` grabs the screen 4 times a second and saves the mean brightness of the whole screen and of the area around the gaze point (`eyetracker/raw/<pid>_<t>_luminance.csv`; needs `pillow`). The analysis uses it to remove the light-driven part of pupil size (`Pupil_LC_*`). `--no-luminance` turns it off.
- **Mouse tracking:** recorded in all three shops, identically in both arms, as an outcome measure (`study/MOUSE_RULES.md`). It adds no trigger beyond the 400 ms hover already in the design.

## Research questions and hypotheses

- **RQ1 (primary): detection.** Do eye and mouse markers in the 5 s before a decision predict falling for a dark pattern better than behaviour alone? Pre-registered in `ANALYSIS_PLAN.md`, script `analysis/detection.py`.
- **H2 (transfer, two-sided).** Adaptive and none differ in Phase 3 resistance, controlling for Phase 1 and shop order. Framed as nudge vs boost (Hertwig & Grüne-Yanoff, 2017): a nudge changes behaviour while it is on screen, a boost builds skill that lasts once it is gone.
- **H1 (manipulation check).** Adaptive resists more than none in Phase 2.
- **H3 (complacency, exploratory).** On the catch pattern, Adaptive resists less than none (Parasuraman & Manzey, 2010).
- **Knowledge (secondary).** Adaptive and none differ in spotting tricks on unseen shops (Phase 4 recognition test).
- **Exploratory.** Baseline susceptibility moderates the Adaptive − none difference.

Call the system **adaptive**, not personalised: it reacts to live behaviour, gaze and load and keeps no stored profile.

## Decisions taken in the code (review these)

1. **TechBuy Task 1 wording.** "At least 16 GB RAM and a battery life of **at least** 15 hours". NovaBook (1) and ZenBook (4) meet it; SwiftBook (2) now has 12 hours and fails; PeakBook (3) fails. Every site also asks on "End Task 1": *"Does the product in your cart meet all of the requirements?"* (yes / no / not sure).
2. **Bag task criteria.** ≥ 2 compartments with a laptop section and a books/stationery section, plus a bottle holder. Scholar Pro (21) and Top Clasp (24) meet all three.
3. **NutriNova upsell restored.** `INCLUDE_UPSELL_STEP = true` in `c3-nodarkpatterns/src/pages/Cart.jsx` restores cart → upsell → checkout, as on the other two sites.
4. **PaperNook and NutriNova show zero messages.** `shouldShowIntervention` returns false unless `VITE_C2_INTERVENTIONS=on`.
5. **Obstruction is present on all three sites** (terms → "pause" → retention offer). The pause and delete buttons log `membership_status_update`.
6. **`Successfully_Cancelled` is kept** as the obstruction rule: Resisted = membership status `cancelled` at "End Task 3".
7. **Fees are the same** on the cart and the confirmation page on every site.
8. **The per-task Microsoft Forms are removed.** The raw NASA-TLX is asked in the runner after each shop instead.
9. **Each shop is locked until "Start Task"**, and "End Task" works only when the task is complete.

## Open items

- **Discount framing** only singles out the patterned product on TechBuy; bags and proteins show similar discounts on every product. **Scarcity** never triggers on the bag or protein task products. Both are therefore TechBuy-only and reported separately.
- **Debrief.** Fill in the highlighted placeholders in `session-runner/public/debrief.html` (withdrawal deadline, researcher contact, ethics committee contact and reference number). The runner logs a warning while any remain.
