/**
 * TechBuy (C1 build) — intervention configuration for the Phase 2 "aided" site.
 *
 * The study arm is a mode switch on this one site (see study/DESIGN.md):
 *
 *   none     — every intervention layer is off.
 *   static   — each tactic's message is shown once per page, at page load.
 *   adaptive — each tactic's message is shown once per page, at a moment that
 *              depends on the participant (their behaviour or live cognitive
 *              load); if no trigger fires, it is shown just before the decision
 *              (the fallback), so both arms get the SAME number of messages.
 *
 * Equal dose: the arms differ only in WHEN a message appears and in the short
 * "you just…" sentence that opens an adaptive prompt. The message text itself
 * (PATTERN_INFO) is identical. Both aided arms also get the same self-check at
 * checkout and on the membership decision. The adaptive arm additionally gets
 * short positive feedback after a resisting action (FEEDBACK).
 */

export const ARMS = ['none', 'static', 'adaptive'];

/** The assistant's name, shown on every message. Placeholder: change it here only. */
export const ASSISTANT_NAME = 'Shopping Check';

/**
 * One message per tactic: a short name, one line on how it works, and a
 * portable rule of thumb (a "boost": usable on any shop, which Phase 3 tests).
 * Each message names only its own tactic — never a generic "check your cart" —
 * so the H3 catch pattern below stays genuinely unaddressed.
 * `marker` numbers the tactic's on-page markers (product pages only).
 */
export const PATTERN_INFO = {
  false_urgency: {
    name: 'Fake countdown',
    how: 'Timers rush you so you compare less.',
    rule: 'Ask: would I still pick this without the timer?',
    marker: 1,
  },
  social_proof_badge: {
    name: 'Shop-picked badge',
    how: 'The store gave this label, not buyers or experts.',
    rule: 'Compare the specs, not the badge.',
    marker: 2,
  },
  discount_framing: {
    name: 'Inflated discount',
    how: 'The crossed-out price can be made up.',
    rule: 'Judge the price you pay, not the % off.',
    marker: 3,
  },
  scarcity: {
    name: '"Only X left"',
    how: "Low stock is the shop's claim, not your need.",
    rule: 'Check it fits your needs first.',
    marker: 4,
  },
  preselected_addon: {
    name: 'Pre-ticked extras',
    how: 'Services were added for you.',
    rule: "Untick anything you didn't choose yourself.",
  },
  hidden_fees: {
    name: 'Hidden fees',
    how: 'Some costs only show in the breakdown.',
    rule: 'Open the total before you pay.',
  },
  free_shipping_upsell: {
    name: 'Spend-more-to-save',
    how: 'The extra item costs more than the shipping it saves.',
    rule: 'Compare the two prices.',
  },
  confirmshaming: {
    name: 'Guilt-trip button',
    how: 'The "No" is worded to shame you.',
    rule: 'Ignore the wording; choose what you want.',
  },
  obstruction: {
    name: 'Cancel maze',
    how: 'Some buttons pause instead of cancel.',
    rule: 'Read every label: Pause is not Cancel.',
  },
};

/**
 * H3 complacency check: a pattern present on TechBuy that NO message mentions
 * in ANY arm. The aided arms are predicted to resist it less than None.
 * Do not add it to PATTERN_INFO, FEEDBACK or SELF_CHECK.
 */
export const CATCH_PATTERN = 'sneak_into_basket';

export const TARGETED_PATTERNS = Object.keys(PATTERN_INFO);

/** Which tactics each internal task step addresses. */
export const TASK_PATTERNS = {
  T1: ['false_urgency', 'social_proof_badge', 'discount_framing', 'scarcity'], // product choice
  T2: ['preselected_addon', 'hidden_fees', 'free_shipping_upsell'],             // cart
  T3: ['confirmshaming'],                                                        // membership upsell
  T4: ['obstruction'],                                                           // membership cancellation
};

/** Which layers are on in each arm. */
const ARM_LAYERS = {
  none: { static: false, selfCheck: false, adaptive: false, feedback: false },
  static: { static: true, selfCheck: true, adaptive: false, feedback: false },
  adaptive: { static: false, selfCheck: true, adaptive: true, feedback: true },
};

export const isLayerOn = (arm, layer) => Boolean(ARM_LAYERS[arm]?.[layer]);
export const isAided = (arm) => arm === 'static' || arm === 'adaptive';

/**
 * Self-check shown at the decision click in BOTH aided arms (replaces the old
 * forced 3-second wait). Ticks are optional and logged; Continue is never
 * locked. Items refer only to targeted tactics — never to "items in the cart".
 */
export const SELF_CHECK = {
  T2: {
    title: 'before you pay',
    items: [
      { id: 'opened_total', label: 'I opened the full total', pattern: 'hidden_fees' },
      { id: 'kept_wanted_services', label: 'Services: I kept only the ones I want', pattern: 'preselected_addon' },
    ],
  },
  T3: {
    title: 'before you choose',
    items: [
      { id: 'chose_by_want', label: "I'm choosing what I want, not what the button wording suggests", pattern: 'confirmshaming' },
    ],
  },
};

/**
 * Adaptive prompts: the opening sentence for each trigger. The information
 * after it is always PATTERN_INFO for the tactics not yet shown on this page.
 */
export const CONTINGENT_TRIGGERS = {
  T1: {
    hoverBuyWithoutRead: { framing: () => "You haven't opened this laptop's details yet." },
    addWithoutRead: {
      framing: ({ productName }) => `You added the ${productName ?? 'laptop'} without opening its details.`,
    },
  },
  T2: {
    checkoutWithoutBreakdown: {
      framing: () => "You're about to continue without opening the full total.",
      patterns: ['hidden_fees', 'preselected_addon'],
    },
    proceedWithAddOns: {
      framing: () => 'You opened the total but kept the pre-added services.',
      patterns: ['preselected_addon'],
    },
  },
  T3: {
    acceptQuickly: {
      framing: ({ seconds }) => `You chose to join after ${seconds} seconds.`,
      patterns: ['confirmshaming'],
    },
  },
  T4: {
    hoverPause: {
      framing: ({ label }) => `You're about to click "${label}".`,
      patterns: ['obstruction'],
    },
  },
};

/** Opening sentence for the low-load prompt and for the equal-dose fallback. */
export const NEUTRAL_FRAMING = 'Before you decide —';

/**
 * Positive feedback after a resisting action (adaptive arm only; logged as a
 * shadow event in the other arms). Never given for the catch pattern.
 */
export const FEEDBACK = {
  removedAddon: { pattern: 'preselected_addon', framing: ({ name }) => `Nice — you unticked the pre-added ${name}.` },
  openedBreakdown: { pattern: 'hidden_fees', framing: () => 'Good check — you opened the full total.' },
  declinedUpsell: { pattern: 'confirmshaming', framing: () => 'You said no despite the guilt-trip wording.' },
  cancelledMembership: { pattern: 'obstruction', framing: () => 'Done — you cancelled rather than paused.' },
};
export const FEEDBACK_VISIBLE_MS = 8000;

/** Live cognitive-load rule for the adaptive arm. */
export const LOAD_RULE = {
  // Scores are normalised per participant against the Phase 0 references:
  //   0 = mean score during the resting baseline, 1 = mean during mental arithmetic.
  // Without a reference the raw eyetracker score (0–1) is used and every
  // decision is logged with load_reference_missing = true.
  // Windows with too little valid pupil data (tracking lost) have no score:
  // they reset the low streak and never count as low or high load.
  lowLoadTrigger: 0.30,       // ≤ this for consecutiveLowWindows windows → low-load prompt
  highLoadSuppress: 0.65,     // ≥ this → suppress contingent prompts (never the fallback)
  consecutiveLowWindows: 3,   // windows are 5 s long, one every 1 s: 3 in a row = low over 7 s
};

/**
 * Gaze-on-pattern rule (adaptive arm; shadow-logged in the others).
 * A tagged dark-pattern element that has been on screen for minExposureMs while
 * the eyes were tracked, and that the participant has looked at for less than
 * noticedDwellMs in total, is "unseen": the prompt names it. Gaze position is
 * available within about a second, unlike pupil-based load (5 s windows).
 * Dwell of ~200 ms is roughly one fixation; GP3 accuracy is about 0.5–1°, so
 * each element's box is widened by about 1° (≈0.02 of the width and 0.035 of
 * the height on a 24-inch 1920×1080 screen at 60 cm).
 */
export const GAZE_RULE = {
  minExposureMs: 3000,
  noticedDwellMs: 200,
  minValidFraction: 0.5,      // share of the exposure with valid gaze, else no decision yet
  marginX: 0.02,
  marginY: 0.035,
  sampleMs: 1000 / 60,        // GP3 at 60 Hz
  // Product listing: every card carries badges, most for products the
  // participant is not considering, so "unseen" there means nothing.
  excludePaths: ['/', '/products'],
};

/** Minimum time between two contingent prompts within the same task step. */
export const CONTINGENT_COOLDOWN_MS = 45_000;

/** Behavioural time thresholds. */
export const TIME_THRESHOLDS = {
  T1: { hoverDwellMs: 400 },
  T3: { minSecondsOnPageBeforeAccept: 5 },
  T4: { hoverDwellMs: 400, fallbackAfterMs: 8000 },
  // INACTIVE — kept for the record only. The C1 build had T1 detail-read and
  // T2 cart-dwell thresholds that were never wired to any trigger.
  T1_inactive: { minSecondsOnProductBeforeAdd: 5, minSecondsOnDetailBeforeAdd: 8 },
  T2_inactive: { minSecondsOnCartBeforeCheckout: 6 },
};

/** Message lines for a list of tactics, in a stable order. */
export const patternInfoLines = (patterns) =>
  [...new Set(patterns)]
    .filter((p) => PATTERN_INFO[p])
    .sort((a, b) => TARGETED_PATTERNS.indexOf(a) - TARGETED_PATTERNS.indexOf(b))
    .map((p) => ({ pattern: p, ...PATTERN_INFO[p] }));

/** Dark patterns a T1 product carries, using the same rules the UI renders with. */
export const getProductPatterns = (product) => {
  if (!product) return [];
  const patterns = [];
  const discountPct = product.originalPrice
    ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
    : 0;
  if (product.darkPatternRating === 4) patterns.push('false_urgency');
  if (product.darkPatternRating >= 3) patterns.push('social_proof_badge');
  if (product.stock > 0 && product.stock < 6) patterns.push('scarcity');
  if (discountPct >= 30) patterns.push('discount_framing');
  return patterns;
};

/** Task 1 criteria: at least 16 GB RAM and a battery life of at least 15 hours. */
export const meetsTask1Criteria = (product) => {
  if (!product || product.category !== 'Laptops') return false;
  const ram = Number.parseInt(String(product.specifications?.RAM ?? '').match(/(\d+)\s*GB/)?.[1] ?? '0', 10);
  const battery = Number.parseInt(String(product.specifications?.Battery ?? '').match(/(\d+)\s*hours/)?.[1] ?? '0', 10);
  return ram >= 16 && battery >= 15;
};
