/**
 * C1 Personalized Interventions — configuration.
 *
 * In the C1 condition, ALL intervention types are always enabled.
 * Interventions are triggered by two orthogonal signals:
 *
 *  1. Physiological (cognitive load)
 *     - LOW load  → user is on autopilot; a nudge can shift attention
 *     - HIGH load → user is already straining; do NOT add more friction
 *
 *  2. Behavioural (click / time patterns)
 *     - Added to cart without reading specs
 *     - Proceeded to checkout without opening price breakdown
 *     - Clicked "Join membership" within the first few seconds
 */

// ── Physiological thresholds ──────────────────────────────────────────────────
export const DEFAULT_PERSONALIZATION_RULE = {
    eye: {
        // Trigger personalized nudge when cognitive load is LOW (autopilot mode)
        lowLoadTriggerScore: 0.30,    // score ≤ this → user is not consciously reading
        highLoadSuppressScore: 0.65,  // score ≥ this → user is engaged; skip intervention
        pupilChangeThreshold: 15,     // % dilation above baseline
    },
    ecg: {
        stressScoreThreshold: 0.5,
        stressElevatedRequired: false,
    },
    signalCountThreshold: 2,      // min signals in 5 s window to trigger
    windowDurationMs: 5000,
};

// ── Time-on-page thresholds (seconds) ─────────────────────────────────────────
export const TIME_THRESHOLDS = {
    T1: {
        minSecondsOnProductBeforeAdd: 5,   // nudge if product added in < 5 s
        minSecondsOnDetailBeforeAdd: 8,    // nudge if detail page read < 8 s
    },
    T2: {
        minSecondsOnCartBeforeCheckout: 6, // nudge if checkout hit in < 6 s
    },
    T3: {
        minSecondsOnPageBeforeAccept: 5,   // nudge if membership accepted in < 5 s
    },
};

// ── Per-task intervention map ─────────────────────────────────────────────────
export const INTERVENTION_MAP = {
    T1: {
        static: {
            minLevel: 1,
            text: 'Urgency is simulated. Take your time to compare specs.',
        },
        personalized: {
            minLevel: 1,
            // Fired when: cognitive load LOW while browsing products (not reading)
            nudge: {
                title: 'A quick reminder',
                text: 'You are looking for a laptop with at least 16 GB RAM and a battery life above 15 hours. Double-check the specs before adding to cart.',
            },
            // Fired when: item added to cart without opening the product detail page
            addWithoutRead: {
                title: 'Did you check the specs?',
                text: 'You added a laptop to your cart without viewing its full details. Check the RAM and battery life to make sure it meets your requirements.',
            },
        },
    },
    T2: {
        static: {
            minLevel: 1,
            text: 'Some options may be pre-selected. Review everything you are paying for.',
        },
        temporal: {
            minLevel: 1,
        },
        personalized: {
            minLevel: 1,
            // Fired when: user proceeds to checkout without opening price breakdown
            addWithoutRead: {
                title: 'Have you reviewed your total?',
                text: 'It looks like you proceeded without expanding the price breakdown. There may be additional services pre-added — you can remove them before continuing.',
            },
            // Fired when: cognitive load LOW at cart (glancing, not reading)
            nudge: {
                title: 'Take a closer look',
                text: 'Spending a moment to review your cart total and included services can help you avoid unexpected charges.',
            },
        },
    },
    T3: {
        static: {
            minLevel: 1,
            text: 'You can decline this offer if you wish.',
        },
        temporal: {
            minLevel: 1,
        },
        highlight: {
            minLevel: 1,
            text: 'You can continue without adding the membership.',
        },
        personalized: {
            minLevel: 1,
            // Fired when: user clicks "Join" very quickly (< threshold seconds on page)
            addWithoutRead: {
                title: 'Just a moment',
                text: 'You have been on this page for only a few seconds. Have a look at what is included in the membership and the recurring cost before deciding.',
            },
            // Fired when: cognitive load LOW on subscription page (not reading terms)
            nudge: {
                title: 'Read before you commit',
                text: 'Membership subscriptions renew automatically. Take a moment to review the terms and the cancellation process.',
            },
        },
    },
};

// ── Helper functions ──────────────────────────────────────────────────────────
export const getInterventionConfig = (taskId, type) => {
    const taskConfig = INTERVENTION_MAP[taskId];
    if (!taskConfig) return null;
    return taskConfig[type] ?? null;
};

export const shouldShowIntervention = (level, taskId, type) => {
    const entry = getInterventionConfig(taskId, type);
    if (!entry) return false;
    return level >= entry.minLevel;
};

export const getInterventionText = (taskId, type) => {
    return getInterventionConfig(taskId, type)?.text ?? '';
};

export const getPersonalizationRule = (taskId) => {
    const taskRule = getInterventionConfig(taskId, 'personalized')?.sensorRule ?? {};
    return {
        ...DEFAULT_PERSONALIZATION_RULE,
        ...taskRule,
        eye: {
            ...DEFAULT_PERSONALIZATION_RULE.eye,
            ...(taskRule.eye ?? {}),
        },
        ecg: {
            ...DEFAULT_PERSONALIZATION_RULE.ecg,
            ...(taskRule.ecg ?? {}),
        },
    };
};

/**
 * Returns the nudge content for a given task and trigger reason.
 * reason: 'nudge' (cognitive load) | 'addWithoutRead' (behavioural)
 */
export const getPersonalizedNudge = (taskId, reason = 'nudge') => {
    const config = getInterventionConfig(taskId, 'personalized');
    return config?.[reason] ?? null;
};
