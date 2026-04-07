import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { useLogger } from './LoggingContext';
import { useAuth } from './AuthContext';
import { getInterventionConfig, shouldShowIntervention } from '../data/interventionConfig';

const InterventionContext = createContext();

export const useIntervention = () => {
  const context = useContext(InterventionContext);
  if (!context) {
    throw new Error('useIntervention must be used within InterventionProvider');
  }
  return context;
};

export const InterventionProvider = ({ children }) => {
  const { logEvent } = useLogger();
  const { user } = useAuth();
  const [activeInterventions, setActiveInterventions] = useState({});
  const [signals, setSignals] = useState([]);
  const interventionLevel = user?.interventionLevel ?? 1;

  const canShowIntervention = useCallback((taskId, type) => {
    return shouldShowIntervention(interventionLevel, taskId, type);
  }, [interventionLevel]);

  // --- 1. Signal Processing (Personalized) ---
  const addSignal = useCallback((type, value, taskId) => {
    const timestamp = Date.now();
    setSignals(prev => {
      // Keep only signals from last 5 seconds
      const valid = [...prev, { type, value, timestamp, taskId }].filter(
        s => timestamp - s.timestamp < 5000
      );
      
      // Check personalization rule: >= 2 signals in 5s
      const taskSignals = valid.filter(s => s.taskId === taskId);
      if (canShowIntervention(taskId, 'personalized') && taskSignals.length >= 2) {
        // Trigger personalized intervention if not already triggered
        if (!activeInterventions[`${taskId}-personalized`]) {
          triggerPersonalizedIntervention(taskId, taskSignals);
        }
      }
      return valid;
    });
  }, [activeInterventions, canShowIntervention]);

  const triggerPersonalizedIntervention = (taskId, triggerSignals) => {
    console.log(`[Intervention] Personalized Triggered for ${taskId}`);
    setActiveInterventions(prev => ({
      ...prev,
      [`${taskId}-personalized`]: {
        type: 'personalized',
        taskId,
        visible: true,
        signals: triggerSignals.map(s => s.type).join('+')
      }
    }));
    
    logIntervention(taskId, 'personalized', 'signal_threshold_crossed', 'triggered');
  };

  // --- 2. Intervention Logging ---
  const logIntervention = (taskId, type, reason, action) => {
    // Log via the main logger (custom event type)
    logEvent(taskId, 'intervention_event', null, `intervention-${type}`, {
      intervention_level: interventionLevel,
      intervention_type: type,
      trigger_reason: reason,
      user_action: action
    });
  };

  // --- 3. Check & Trigger Logic ---
  const checkIntervention = (taskId, triggerType, onContinue) => {
    const temporalConfig = getInterventionConfig(taskId, 'temporal');

    if (
      triggerType === 'click' &&
      temporalConfig &&
      canShowIntervention(taskId, 'temporal') &&
      !activeInterventions[`${taskId}-temporal`]
    ) {
      setActiveInterventions(prev => ({
        ...prev,
        [`${taskId}-temporal`]: {
          type: 'temporal',
          taskId,
          visible: true,
          onComplete: onContinue
        }
      }));
      logIntervention(taskId, 'temporal', triggerType, 'triggered');
      return false; // Block original action
    }

    // If no intervention blocks, proceed
    return true;
  };

  const dismissIntervention = (key, result) => {
    const intervention = activeInterventions[key];
    if (!intervention) return;

    logIntervention(intervention.taskId, intervention.type, 'user_dismiss', result);
    
    setActiveInterventions(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

    // If it was a blocking temporal intervention, proceed
    if (intervention.onComplete && result === 'followed') {
        // In some designs, 'followed' might mean "go back", 'dismissed' means "continue".
        // Let's assume for temporal delay: completion = continue.
        intervention.onComplete();
    }
  };

  const value = useMemo(() => ({
    activeInterventions,
    checkIntervention,
    dismissIntervention,
    addSignal,
    logIntervention,
    interventionLevel,
    canShowIntervention,
  }), [activeInterventions, addSignal, canShowIntervention, interventionLevel]);

  return <InterventionContext.Provider value={value}>{children}</InterventionContext.Provider>;
};
