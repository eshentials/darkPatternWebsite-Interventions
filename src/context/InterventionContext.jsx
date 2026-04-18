import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from 'react';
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

  // Watch stress state — updated via submitWatchStress from WatchContext
  const [watchStress, setWatchStress] = useState({ level: 'Not Stressed', score: 0, elevated: false });
  const prevWatchStress = useRef(watchStress);

  // Eye tracking cognitive load state — updated via submitEyeSignal from EyeTrackingContext
  const [eyeCognitiveLoad, setEyeCognitiveLoad] = useState({ level: 'Low', score: 0, elevated: false, pupilChange: 0, aoiHits: {} });
  const prevEyeLoad = useRef(eyeCognitiveLoad);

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

  /**
   * submitWatchStress — called by the WatchContext when a new stress reading arrives.
   *
   * Mechanism:
   *   1. WatchContext polls /api/watch/status every 5s
   *   2. When a new reading has stress_level = Mild or High, WatchContext calls
   *      submitWatchStress({ level, score, elevated })
   *   3. This updates the internal watchStress state
   *   4. The useEffect below fires addSignal('watch_stress', score, taskId)
   *      for each active task where personalized interventions are enabled
   *   5. If enough signals accumulate (≥2 in 5s, which happens naturally at
   *      30s window intervals during sustained stress), the personalized
   *      intervention triggers
   *
   * This means: a single stress reading alone won't trigger an intervention.
   * Sustained stress (multiple windows) will accumulate signals and eventually
   * trigger personalized interventions — matching the study's goal of responding
   * to genuine physiological stress responses to dark patterns.
   */
  const submitWatchStress = useCallback((stressData) => {
    setWatchStress(stressData);
  }, []);

  /**
   * submitEyeSignal — called by EyeTrackingContext when a new cognitive load reading arrives.
   *
   * When cognitive load is Moderate or High, injects 'eye_cognitive_load' signals
   * for all active tasks. If enough signals accumulate (≥2 in 5s), the personalized
   * intervention triggers — matching the study's goal of responding to genuine
   * physiological indicators of manipulation by dark patterns.
   */
  const submitEyeSignal = useCallback((eyeData) => {
    setEyeCognitiveLoad(eyeData);
  }, []);

  // When watch stress changes and is elevated, inject as a signal
  useEffect(() => {
    const prev = prevWatchStress.current;
    prevWatchStress.current = watchStress;

    if (
      (watchStress.level === 'Mild' || watchStress.level === 'High') &&
      (prev.level !== watchStress.level || prev.score !== watchStress.score)
    ) {
      ['T1', 'T2', 'T3'].forEach(taskId => {
        addSignal('watch_stress', watchStress.score, taskId);
      });

      logEvent('WATCH', 'stress_signal', watchStress.level, 'watch-stress-to-intervention', {
        stress_score: watchStress.score,
        stress_elevated: watchStress.elevated,
      });
    }
  }, [watchStress, addSignal, logEvent]);

  // When eye cognitive load changes, inject as a signal
  useEffect(() => {
    const prev = prevEyeLoad.current;
    prevEyeLoad.current = eyeCognitiveLoad;

    if (
      (eyeCognitiveLoad.level === 'Moderate' || eyeCognitiveLoad.level === 'High') &&
      (prev.level !== eyeCognitiveLoad.level || prev.score !== eyeCognitiveLoad.score)
    ) {
      ['T1', 'T2', 'T3'].forEach(taskId => {
        addSignal('eye_cognitive_load', eyeCognitiveLoad.score, taskId);
      });

      logEvent('EYE', 'cognitive_load_signal', eyeCognitiveLoad.level, 'eye-load-to-intervention', {
        cognitive_load_score: eyeCognitiveLoad.score,
        cognitive_load_elevated: eyeCognitiveLoad.elevated,
        pupil_change: eyeCognitiveLoad.pupilChange,
        aoi_hits: eyeCognitiveLoad.aoiHits,
      });
    }
  }, [eyeCognitiveLoad, addSignal, logEvent]);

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
    submitWatchStress,
    watchStress,
    submitEyeSignal,
    eyeCognitiveLoad,
  }), [activeInterventions, addSignal, canShowIntervention, interventionLevel, submitWatchStress, watchStress, submitEyeSignal, eyeCognitiveLoad]);

  return <InterventionContext.Provider value={value}>{children}</InterventionContext.Provider>;
};
