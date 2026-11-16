# Phase 4 questionnaire

Implemented in `session-runner/public/app.js` and saved to `sessions/<pid>/questionnaire.json`. Order as shown to the participant:

1. **Suspicion probe** (everyone, asked first so later items cannot cue it)
   - "What do you think this study was about?" (free text, required)
   - "Was there anything about the study that seemed odd or surprising?" (free text)
2. **Awareness checklist** (everyone). For each of 10 tactics, the participant ticks the sites where they noticed it. An empty row means not noticed. Tactics: countdown timer, low-stock message, "Bestseller"/"Favourite" labels, large crossed-out discounts, pre-added services, an item they didn't add, fees only in the breakdown, free-shipping offer, shaming "No" button, difficult cancellation / pause instead of cancel.
3. **Recognition test** (everyone). 12 snippets from shops the participant never used, in random order (order saved): one for each of the 10 tactics, including the basket sneak, plus 2 honest designs. Each is named from one list: the 10 tactic names, "Not a trick", or "Not sure". Answers and the key are saved in `questionnaire.json` (`recognition`, `recognition_key`, `recognition_order`). It comes after the awareness checklist because it teaches the tactic names.
4. **Trust in the assistant** (static and adaptive arms only). Jian, Bisantz & Drury (2000), 12 items, 1–7, with "system" changed to "assistant" ("the assistant" = the messages on TechBuy). Items 1–5 are distrust items: reverse-score them before averaging.
5. **Intrusiveness** (aided arms only), 1–5 agree: "The messages interrupted what I was doing." and "The messages were annoying."
6. **Perceived autonomy** (everyone), 1–5 agree: "The choices I made on the websites were my own." and "I felt pressured into some choices by the websites." (reverse-score the second item).

Workload is no longer asked at the end. **After each site** (Phases 1–3), the runner asks for a **raw NASA-TLX** (six 0–100 sliders in steps of 5; raw TLX = the unweighted mean; performance runs from perfect = 0 to failure = 100) and "Overall, how satisfied are you with shopping on [site]?" (1–7). Saved to `sessions/<pid>/site_ratings.json` (Schmutz et al., 2009; see `LITERATURE.md`).

Then the debrief (`session-runner/public/debrief.html`; fill in the bracketed placeholders).

The runner learns only whether to show items 4–5 (`showTrustItems`). It never displays the arm.
