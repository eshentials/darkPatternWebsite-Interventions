/**
 * C1 Personalized Interventions — configuration.
 *
 * In the C1 condition, ALL intervention types are always enabled.
 * - Static interventions appear proactively (informational hints).
 * - Personalized / temporal / highlight interventions are triggered
 *   dynamically by physiological sensors:
 *     • Pupil dilation (cognitive load) via Gazepoint GP3
 *     • Heart-rate variability (stress) via BLE watch
 *
 * There are no "levels" in C1 — every participant gets all interventions,
 * with the personalized ones firing when the sensors detect elevated
 * cognitive load or stress.
 */

/**
 * Default thresholds for sensor-based personalized interventions.
 * eye: cognitive load from Gazepoint GP3 pupilometry
 * ecg: stress from BLE heart-rate watch
 */
export const DEFAULT_PERSONALIZATION_RULE = {
    eye: {
        cognitiveLoadThreshold: 0.6,  // score 0–1 from pupil dilation + fixations
        pupilChangeThreshold: 15,     // % dilation above baseline
    },
    ecg: {
        stressScoreThreshold: 0.5,    // score 0–1 from HRV metrics
        stressElevatedRequired: false, // if true, only trigger on sustained stress
    },
    signalCountThreshold: 2,          // min signals in 5s window to trigger
    windowDurationMs: 5000,           // sliding window for signal accumulation
};

export const INTERVENTION_MAP = {
    T1: {
        static: {
            minLevel: 1,
            text: 'Urgency is simulated. Take your time.',
        },
        personalized: {
            minLevel: 1,
        },
    },
    T2: {
        static: {
            minLevel: 1,
            text: 'Some options may be pre-selected. Review what you are paying for.',
        },
        temporal: {
            minLevel: 1,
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
    },
};

export const getInterventionConfig = (taskId, type) => {
    const taskConfig = INTERVENTION_MAP[taskId];
    if (!taskConfig) return null;
    return taskConfig[type] ?? null;
};

/**
 * Returns true if the given intervention type should be shown.
 * In C1, all interventions are always enabled (minLevel = 1),
 * so this always returns true for valid task/type combinations.
 */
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

