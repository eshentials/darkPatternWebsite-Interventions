# Questionnaires

Implemented in `session-runner/public/app.js`.

## Pre-questionnaire (Phase 0, before the eye-tracker rest)

Saved to `sessions/<pid>/pre_questionnaire.json`. The rest period cannot start until it is submitted. Nothing here mentions dark patterns or manipulation; prior knowledge is asked at the end so it cannot cue anyone.

1. Glasses or contact lenses right now (neither / glasses / contacts)
2. Eye condition that affects seeing a screen (no / yes / prefer not to say)
3. Mouse hand (right / left / either)
4. How often they buy online (less than monthly / 1–3 a month / weekly / more than weekly)
5. Usual shopping device (phone / computer / both)
6. Ever bought a backpack online; a laptop online; protein powder or a supplement online (yes / no each)
7. Currently pays for a shopping or delivery membership (yes / no / not sure)
8. Comfort reading product details in English (1–4)

Age, gender and role are asked at login and stored in the session, not in `UnifiedDatabase.csv`.

## After each shop (Phases 1–3)

A **raw NASA-TLX** (six 5-point Likert items, 1–5, none preselected; raw TLX = the unweighted mean, 1–5; performance runs from perfect = 1 to failure = 5) and "Overall, how satisfied are you with shopping on [site]?" (1–7). Saved to `sessions/<pid>/site_ratings.json` (Schmutz et al., 2009; see `LITERATURE.md`).

## Phase 4 questionnaire

Saved to `sessions/<pid>/questionnaire.json`. Order as shown:

1. **Suspicion probe** (everyone, first so later items cannot cue it)
   - "What do you think this study was about?" (free text, required)
   - "Was there anything about the study that seemed odd or surprising?" (free text)
2. **Before today** (everyone)
   - "Before today, had you heard of 'dark patterns' or 'deceptive design' in websites or apps?" (yes / no / not sure) → `prior_dark_patterns`
   - "Have you studied or worked in design, UX, human-computer interaction, marketing or consumer protection?" (yes / no) → `prior_training`
3. **Recognition test** (everyone). 12 snippets from shops the participant never used, in random order (order saved): one for each of the 10 tactics, including the basket sneak, plus 2 honest designs. For each: "Does the design try to push shoppers into something they might not want?" (yes / no / not sure), and if yes, a free-text description of what it pushes them to do and how. No tactic names are shown, so the test does not reward remembering the labels taught on TechBuy. Saved as `recognition` (judgements), `recognition_text`, `recognition_key` and `recognition_order`. It comes before the awareness checklist because the checklist describes the tactics.
   - Scoring (`build_exposures.py`): `Recognition_Targeted_Detected` (trick snippets judged "yes"), `Recognition_Catch_Detected` (the basket sneak), `Recognition_Foils_FalseAlarm` (honest snippets judged "yes"), `Recognition_Unsure`.
   - Coding the descriptions: a coder who does not know the arm reads each "yes" description and writes the tactic it describes (one of the 10 tactic keys in `recognition_key`, or `none`) to `sessions/<pid>/recognition_coded.json`, e.g. `{"r_urgency": "false_urgency", "r_badge": "none"}`. `Recognition_Targeted_Named` and `Recognition_Catch_Named` (judged "yes" and coded as the right tactic) are then filled in. Ideally a second coder codes a subset for agreement.
4. **Awareness checklist** (everyone). For each of 10 tactics, the participant ticks the sites where they noticed it. An empty row means not noticed. Tactics: countdown timer, low-stock message, "Bestseller"/"Favourite" labels, large crossed-out discounts, pre-added services, an item they didn't add, fees only in the breakdown, free-shipping offer, shaming "No" button, difficult cancellation / pause instead of cancel.
5. **Trust in the assistant** (Adaptive arm only). Jian, Bisantz & Drury (2000), 12 items, 1–7, with "system" changed to "assistant" ("the assistant" = the messages on TechBuy). Items 1–5 are distrust items: reverse-score them before averaging.
6. **Intrusiveness** (Adaptive arm only), 1–5 agree: "The messages interrupted what I was doing." and "The messages were annoying."
7. **Perceived autonomy** (everyone), 1–5 agree: "The choices I made on the websites were my own." and "I felt pressured into some choices by the websites." (reverse-score the second item).

Then the debrief (`session-runner/public/debrief.html`; fill in the highlighted placeholders first).

The runner learns only whether to show items 5–6 (`showTrustItems`). It never displays the arm.
