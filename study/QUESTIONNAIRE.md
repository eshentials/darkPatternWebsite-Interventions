# Phase 4 questionnaire

Implemented in `session-runner/public/app.js` and saved to `sessions/<pid>/questionnaire.json`. Order as shown to the participant:

1. **Suspicion probe** (everyone, asked first so later items cannot cue it)
   - "What do you think this study was about?" (free text, required)
   - "Was there anything about the study that seemed odd or surprising?" (free text)
2. **Awareness checklist** (everyone). For each of 10 tactics, the participant ticks the sites where they noticed it. An empty row means not noticed. Tactics: countdown timer, low-stock message, "Bestseller"/"Favourite" labels, large crossed-out discounts, pre-added services, an item they didn't add, fees only in the breakdown, free-shipping offer, shaming "No" button, difficult cancellation / pause instead of cancel.
3. **Trust in the assistant** (static and adaptive arms only). Jian, Bisantz & Drury (2000), 12 items, 1–7, with "system" changed to "assistant" ("the assistant" = the messages on TechBuy). Items 1–5 are distrust items: reverse-score them before averaging.
4. **Intrusiveness** (aided arms only), 1–5 agree: "The messages interrupted what I was doing." and "The messages were annoying."
5. **Perceived autonomy** (everyone), 1–5 agree: "The choices I made on the websites were my own." and "I felt pressured into some choices by the websites." (reverse-score the second item).
6. **Raw NASA-TLX** for the TechBuy site (everyone). Six 0–100 sliders in steps of 5. Raw TLX = the unweighted mean (performance runs from perfect = 0 to failure = 100).

Then the debrief (`session-runner/public/debrief.html`; fill in the bracketed placeholders).

The runner learns only whether to show items 3–4 (`showTrustItems`). It never displays the arm.
