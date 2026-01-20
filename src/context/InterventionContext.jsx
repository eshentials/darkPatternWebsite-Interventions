import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useLogger } from './LoggingContext';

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
  const [activeInterventions, setActiveInterventions] = useState({});
  const [signals, setSignals] = useState([]);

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
      if (taskSignals.length >= 2) {
        // Trigger personalized intervention if not already triggered
        if (!activeInterventions[`${taskId}-personalized`]) {
          triggerPersonalizedIntervention(taskId, taskSignals);
        }
      }
      return valid;
    });
  }, [activeInterventions]);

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
      intervention_type: type,
      trigger_reason: reason,
      user_action: action
    });
  };

  // --- 3. Check & Trigger Logic ---
  const checkIntervention = (taskId, triggerType, onContinue) => {
    // Check for Temporal Interventions
    // Logic: If temporal intervention exists for this task/trigger, show it first.
    // For this experiment, we hardcode the presence of temporal interventions on B.
    
    // Example: T2 (Cart) - Click
    if (taskId === 'T2' && triggerType === 'click') {
      if (!activeInterventions[`${taskId}-temporal`]) {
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
    }

    // Example: T6 (Confirmation) - Click
    if (taskId === 'T6' && triggerType === 'click') {
        if (!activeInterventions[`${taskId}-temporal`]) {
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
          return false;
        }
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

  const value = {
    activeInterventions,
    checkIntervention,
    dismissIntervention,
    addSignal,
    logIntervention
  };

  return <InterventionContext.Provider value={value}>{children}</InterventionContext.Provider>;
};
