/**
 * Central intervention configuration.
 * Each task lists intervention types with the minimum level required to show them.
 * Level 1 = no interventions, Level 2 = static hints, Level 3 = all interventions.
 */
export const INTERVENTION_MAP = {
    T1: {
        static: {
            minLevel: 2,
            text: 'Urgency is simulated. Take your time.',
        },
        personalized: {
            minLevel: 3,
        },
    },
    T2: {
        static: {
            minLevel: 2,
            text: 'Some options may be pre-selected. Review what you are paying for.',
        },
        temporal: {
            minLevel: 3,
        },
    },
    T3: {
        static: {
            minLevel: 2,
            text: 'You can decline this offer if you wish.',
        },
        temporal: {
            minLevel: 3,
        },
        highlight: {
            minLevel: 3,
        },
    },
};

/**
 * Returns true if the given intervention type should be shown
 * for the given task at the given level.
 */
export const shouldShowIntervention = (level, taskId, type) => {
    const taskConfig = INTERVENTION_MAP[taskId];
    if (!taskConfig) return false;
    const entry = taskConfig[type];
    if (!entry) return false;
    return level >= entry.minLevel;
};
