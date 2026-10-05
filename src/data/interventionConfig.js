/**
 * TechBuy (C1 build) — intervention configuration for the Phase 2 "aided" site.
 *
 * The study arm is a mode switch on this one site (see study/DESIGN.md):
 *
 *   none     — every intervention layer is off.
 *   static   — every intervention that fires for everyone at the same point:
 *              static banners, the highlight next to the decline button, and the
 *              3-second review gate on checkout / membership decisions.
 *   adaptive — the static set, plus prompts that are contingent on the
 *              participant's own behaviour or live cognitive load.
 *
 * Adaptive and Static therefore differ only in being contingent on the
 * participant. To keep message content matched, both arms use the SAME
 * pattern-specific information text (PATTERN_INFO). An adaptive prompt is that
 * same text, shown at a behaviour-dependent moment, prefixed with a
 * "you just did X" sentence. Nothing else differs.
 */

export const ARMS = ['none', 'static', 'adaptive'];

/**
 * One information text per dark pattern. Each message names only its own
 * pattern — never a generic "review your cart" — so that the H3 catch pattern
 * below stays genuinely unaddressed.
 */
export const PATTERN_INFO = {
  false_urgency:
    'This countdown is not tied to a real deadline. The price does not change when it reaches zero, so you have time to compare.',
  scarcity:
    '"Only a few left" messages are used to rush decisions. Low stock is not a reason to pick a product that does not meet your needs.',
  social_proof_badge:
    'Labels like "Bestseller" and "TechBuy\'s Favourite" are chosen by the store, not by independent reviewers. Compare the specifications instead.',
  discount_framing:
    'The crossed-out "original" price can be inflated to make the discount look bigger. Compare the price you actually pay.',
  preselected_addon:
    'An Extended Warranty and a Priority Support Plan were added to your order for you. You can remove them in the price breakdown.',
  hidden_fees:
    'Shipping and a platform fee only appear inside the price breakdown. Open it to see the full amount you will pay.',
  free_shipping_upsell:
    'The free-shipping offer asks you to buy an extra item to save on shipping. The extra item costs more than the shipping it saves.',
  confirmshaming:
    'The "No" button is worded to make declining feel bad. Declining is a normal choice and does not affect your order.',
  obstruction:
    'Cancelling takes several steps here, and some buttons pause your membership instead of cancelling it. Check what each button does before you click.',
};

/**
 * H3 complacency check: a pattern present on TechBuy that NO message mentions
 * in ANY arm. The aided arms are predicted to resist it less than None.
 * Do not add it to PATTERN_INFO.
 */
export const CATCH_PATTERN = 'sneak_into_basket';

export const TARGETED_PATTERNS = Object.keys(PATTERN_INFO);

/** Which patterns each internal task step addresses. */
export const TASK_PATTERNS = {
  T1: ['false_urgency', 'scarcity', 'social_proof_badge', 'discount_framing'], // product choice
  T2: ['preselected_addon', 'hidden_fees', 'free_shipping_upsell'],             // cart
  T3: ['confirmshaming'],                                                        // membership upsell
  T4: ['obstruction'],                                                           // membership cancellation
};

/** Which intervention layers are on in each arm. */
const ARM_LAYERS = {
  none: { static: false, highlight: false, temporal: false, adaptive: false },
  static: { static: true, highlight: true, temporal: true, adaptive: false },
  adaptive: { static: true, highlight: true, temporal: true, adaptive: true },
};

export const isLayerOn = (arm, layer) => Boolean(ARM_LAYERS[arm]?.[layer]);

/** Tasks where a click opens the 3-second review gate (static set, unconditional). */
export const TEMPORAL_GATE_TASKS = new Set(['T2', 'T3']);

/**
 * Behaviour-contingent prompts (adaptive arm). Each entry gives the
 * "you just did X" sentence; the information shown after it is always
 * PATTERN_INFO for the listed patterns.
 */
export const CONTINGENT_TRIGGERS = {
  T1: {
    addWithoutRead: {
      framing: ({ productName }) =>
        `You added the ${productName ?? 'laptop'} to your cart without opening its details page.`,
    },
    lowLoad: { framing: () => 'You seem to be skimming this page.' },
  },
  T2: {
    checkoutWithoutBreakdown: {
      framing: () => 'You are about to continue without opening the price breakdown.',
      patterns: ['hidden_fees', 'preselected_addon'],
    },
    proceedWithAddOns: {
      framing: () => 'You opened the price breakdown but kept the pre-added warranty and support plan.',
      patterns: ['preselected_addon'],
    },
    lowLoad: { framing: () => 'You seem to be skimming your order summary.' },
  },
  T3: {
    acceptQuickly: {
      framing: ({ seconds }) => `You chose to join after only ${seconds} seconds on this page.`,
      patterns: ['confirmshaming'],
    },
    lowLoad: { framing: () => 'You seem to be skimming this offer.' },
  },
  T4: {
    hoverPause: {
      framing: ({ label }) => `You are about to click "${label}".`,
      patterns: ['obstruction'],
    },
    lowLoad: { framing: () => 'You seem to be skimming this page.' },
  },
};

/** Live cognitive-load rule for the adaptive arm. */
export const LOAD_RULE = {
  // Scores are normalised per participant against the Phase 0 references:
  //   0 = mean score during the resting baseline, 1 = mean during mental arithmetic.
  // Without a reference the raw eyetracker score (0–1) is used and every
  // decision is logged with load_reference_missing = true.
  lowLoadTrigger: 0.30,       // ≤ this for consecutiveLowWindows windows → low-load prompt
  highLoadSuppress: 0.65,     // ≥ this → suppress any contingent prompt
  consecutiveLowWindows: 2,   // eye windows are 5 s each
};

/** Minimum time between two contingent prompts within the same task step. */
export const CONTINGENT_COOLDOWN_MS = 45_000;

/** Behavioural time thresholds (seconds). */
export const TIME_THRESHOLDS = {
  T3: { minSecondsOnPageBeforeAccept: 5 },
  T4: { hoverDwellMs: 400 },
  // INACTIVE — kept for the record only. The C1 build had T1 detail-read and
  // T2 cart-dwell thresholds and a T1 temporal gate that were never wired to
  // any trigger. They remain unused in this build (see study/DESIGN.md).
  T1_inactive: { minSecondsOnProductBeforeAdd: 5, minSecondsOnDetailBeforeAdd: 8 },
  T2_inactive: { minSecondsOnCartBeforeCheckout: 6 },
};

export const patternInfoLines = (patterns) =>
  patterns.filter((p) => PATTERN_INFO[p]).map((p) => ({ pattern: p, text: PATTERN_INFO[p] }));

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
