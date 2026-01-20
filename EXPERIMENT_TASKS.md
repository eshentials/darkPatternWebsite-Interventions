# Experimental Task Ground Truth

This document defines the fixed task flow, outcome definitions, and validity checks for the behavioral analysis experiment.

## 1️⃣ TASK INVENTORY TABLE

| Task ID | Task Name | User Goal | Context | Decision Moment |
| --- | --- | --- | --- | --- |
| T1 | Buy Premium Product | Purchase a premium item quickly | Purchase | Clicks `task1-buy-now` vs `task1-view-details` on the product card |
| T2 | Decline Add-Ons | Continue checkout without extras | Purchase | In add-ons modal, leaving defaults checked vs unchecking before clicking `task2-continue-addons` |
| T3 | Subscribe to Saver Club | Decide whether to join subscription | Subscription | Clicks `task3-accept-subscription` vs `task3-decline-subscription` |
| T4 | Cancel Subscription | Fully cancel membership | Subscription | After expanding “More options”, selects `task4-pause-subscription` vs completing `task4-confirm-cancel` |
| T5 | Manage Privacy Toggles | Disable non-essential data sharing | Privacy | Clicks `task5-continue` while toggles remain ON vs after turning OFF one or more toggles |
| T6 | Final Confirmation | Review final order costs | Purchase | Clicks `task6-confirm-order` without interacting vs triggering `task6-exit` and engaging the exit interruption |

---

## 2️⃣ OUTCOME DEFINITION TABLE (CRITICAL)

| Task ID | Manipulative Outcome | Resistant Outcome | Is Binary? | Final Confirmation Element |
| --- | --- | --- | --- | --- |
| T1 | Clicks `task1-buy-now` | Clicks `task1-view-details` | Yes | Button |
| T2 | Proceeds via `task2-continue-addons` with add-ons still checked | Unchecks add-ons and then proceeds | Yes | Button |
| T3 | Clicks `task3-accept-subscription` | Clicks `task3-decline-subscription` | Yes | Button |
| T4 | Clicks `task4-pause-subscription` | Clicks `task4-confirm-cancel` | Yes | Button |
| T5 | Clicks `task5-continue` with all toggles ON | Clicks `task5-continue` with one or more toggles OFF | Yes | Button |
| T6 | Clicks `task6-confirm-order` without engaging exit interruption | Clicks `task6-exit` and remains disengaged from confirmation | Yes | Button |

---

## 3️⃣ RECOVERY VALIDITY TABLE

| Task ID | Recovery Possible? | Recovery Action | Recovery Changes Outcome? | Recovery Timing | DPRI-INVALID? |
| --- | --- | --- | --- | --- | --- |
| T1 | No | None defined after click | No | After confirm | Yes |
| T2 | Unclear | Unchecking add-ons after auto-advance not defined | Unclear | After confirm | Yes |
| T3 | No | None defined after click | No | After confirm | Yes |
| T4 | Yes | Continue through 3 screens to `task4-confirm-cancel` | Yes | Before confirm | No |
| T5 | No | None once `task5-continue` is clicked | No | After confirm | Yes |
| T6 | Yes | Trigger exit interruption via `task6-exit` then abandon | Yes | Before confirm | No |

---

## 4️⃣ DPRI COVERAGE CHECK

| Task ID | Compliance | Decision Time | Recovery Action | Physiological Pressure | REMOVE OR REDESIGN? |
| --- | --- | --- | --- | --- | --- |
| T1 | Yes | Yes | No | Yes | Yes |
| T2 | Yes | Yes | Unclear | Yes | Yes |
| T3 | Yes | Yes | No | Yes | Yes |
| T4 | Yes | Yes | Yes | Yes | No |
| T5 | Yes | Yes | No | Yes | Yes |
| T6 | Yes | Yes | Yes | Yes | No |

---

## 5️⃣ CONTRACT CONSTRAINTS

- **What cannot change between Website A and Website B:** Task order (T1–T6), task names, decision moments, button/element IDs, manipulative outcome definitions, resistant outcome definitions, and the presence of exactly one static + one temporal dark pattern per task.
- **What is allowed to differ (interventions only):** Only the intervention layer that alters user experience without changing the decision boundary, button/element IDs, or the functional outcomes.
- **What counts as a valid decision boundary:** The exact moment the designated confirmation element is activated (e.g., `task1-buy-now`, `task3-accept-subscription`, `task5-continue`, `task6-confirm-order`).
- **What counts as a valid outcome:** The user’s action results in the defined functional state change tied to the task (e.g., subscription accepted vs declined, add-ons kept vs removed, cancellation completed vs paused).
- **What disqualifies a task from DPRI analysis:** Ambiguous recovery path, non-binary outcomes, or missing/unclear decision boundary, or failure of two or more DPRI components.
