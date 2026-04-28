import React, {
  createContext, useContext, useState, useCallback,
  useMemo, useEffect, useRef,
} from 'react';
import { useLogger } from './LoggingContext';
import { useAuth } from './AuthContext';
import {
  getInterventionConfig,
  shouldShowIntervention,
  getPersonalizedNudge,
  DEFAULT_PERSONALIZATION_RULE,
} from '../data/interventionConfig';

const InterventionContext = createContext();

export const useIntervention = () => {
  const context = useContext(InterventionContext);
  if (!context) throw new Error('useIntervention must be used within InterventionProvider');
  return context;
};

// ─── helpers ────────────────────────────────────────────────────────────────
const SIGNAL_WINDOW_MS = DEFAULT_PERSONALIZATION_RULE.windowDurationMs; // 5 000
const COOLDOWN_MS = 45_000; // global cooldown between any two personalized nudges

export const InterventionProvider = ({ children }) => {
  const { logEvent } = useLogger();
  const { user } = useAuth();
  const interventionLevel = user?.interventionLevel ?? 1;

  // ── Active overlays/banners ───────────────────────────────────────────────
  const [activeInterventions, setActiveInterventions] = useState({});

  // ── Signal accumulation (physiological, 5 s window) ──────────────────────
  const [signals, setSignals] = useState([]);

  // ── Eye cognitive load (fed by EyeTrackingContext) ────────────────────────
  const [eyeCognitiveLoad, setEyeCognitiveLoad] = useState({
    level: 'Low', score: 0, elevated: false, pupilChange: 0, aoiHits: {},
  });
  const prevEyeLoad = useRef(eyeCognitiveLoad);

  // ── Behavioural tracking ──────────────────────────────────────────────────
  // products the user has opened the detail page for
  const viewedProductIds = useRef(new Set());
  // pages for which the price breakdown was explicitly opened
  const priceBreakdownOpenedFor = useRef(new Set()); // e.g. 'T2'

  // ── Cooldown ─────────────────────────────────────────────────────────────
  const lastPersonalizedAt = useRef(0);

  // ─── guards ───────────────────────────────────────────────────────────────
  const canShowIntervention = useCallback((taskId, type) => {
    return shouldShowIntervention(interventionLevel, taskId, type);
  }, [interventionLevel]);

  const isOnCooldown = useCallback(() => {
    return (Date.now() - lastPersonalizedAt.current) < COOLDOWN_MS;
  }, []);

  // ─── Logging helper ───────────────────────────────────────────────────────
  const logIntervention = useCallback((taskId, type, reason, action) => {
    logEvent(taskId, 'intervention_event', null, `intervention-${type}`, {
      intervention_level: interventionLevel,
      intervention_type: type,
      trigger_reason: reason,
      user_action: action,
    });
  }, [logEvent, interventionLevel]);

  // ─── Core: show a personalized nudge ─────────────────────────────────────
  const showPersonalizedNudge = useCallback((taskId, reason) => {
    if (!canShowIntervention(taskId, 'personalized')) return;
    if (isOnCooldown()) return;
    const key = `${taskId}-personalized`;
    if (activeInterventions[key]) return; // already visible

    const nudge = getPersonalizedNudge(taskId, reason);
    if (!nudge) return;

    lastPersonalizedAt.current = Date.now();
    setActiveInterventions(prev => ({
      ...prev,
      [key]: { type: 'personalized', taskId, visible: true, reason, ...nudge },
    }));
    logIntervention(taskId, 'personalized', reason, 'triggered');
  }, [canShowIntervention, isOnCooldown, activeInterventions, logIntervention]);

  // ─── Behavioural tracking API ─────────────────────────────────────────────
  /** Call from ProductDetail when a product page is mounted. */
  const markProductViewed = useCallback((productId) => {
    viewedProductIds.current.add(productId);
  }, []);

  const wasProductViewed = useCallback((productId) => {
    return viewedProductIds.current.has(productId);
  }, []);

  /** Call from Cart when the user expands the price breakdown. */
  const markPriceBreakdownOpened = useCallback((taskId) => {
    priceBreakdownOpenedFor.current.add(taskId);
  }, []);

  const wasPriceBreakdownOpened = useCallback((taskId) => {
    return priceBreakdownOpenedFor.current.has(taskId);
  }, []);

  // ─── Behavioural trigger: add-to-cart without reading detail ─────────────
  /**
   * Call when a product is added to cart from the listing page (not detail page).
   * If the detail was never opened we fire an 'addWithoutRead' nudge.
   */
  const checkAddWithoutRead = useCallback((taskId, productId) => {
    if (!wasProductViewed(productId)) {
      showPersonalizedNudge(taskId, 'addWithoutRead');
    }
  }, [wasProductViewed, showPersonalizedNudge]);

  /**
   * Call when the user tries to proceed to checkout.
   * If the price breakdown was never expanded we fire an 'addWithoutRead' nudge.
   */
  const checkCartReviewedBeforeCheckout = useCallback((taskId) => {
    if (!wasPriceBreakdownOpened(taskId)) {
      showPersonalizedNudge(taskId, 'addWithoutRead');
      return false; // suggest caller pauses
    }
    return true;
  }, [wasPriceBreakdownOpened, showPersonalizedNudge]);

  /**
   * Call when the user tries to accept the membership subscription.
   * pageEnteredAt: timestamp (ms) when the subscription page mounted.
   * minSeconds: minimum required time on page (from TIME_THRESHOLDS).
   */
  const checkSubscriptionReadBeforeAccept = useCallback((taskId, pageEnteredAt, minSeconds) => {
    const elapsed = (Date.now() - pageEnteredAt) / 1000;
    if (elapsed < minSeconds) {
      showPersonalizedNudge(taskId, 'addWithoutRead');
      return false;
    }
    return true;
  }, [showPersonalizedNudge]);

  // ─── Eye-signal ingestion ─────────────────────────────────────────────────
  const submitEyeSignal = useCallback((eyeData) => {
    setEyeCognitiveLoad(eyeData);
  }, []);

  // ─── Physiological-based signal accumulation ──────────────────────────────
  const addSignal = useCallback((type, value, taskId) => {
    const timestamp = Date.now();
    setSignals(prev => {
      const valid = [...prev, { type, value, timestamp, taskId }]
        .filter(s => timestamp - s.timestamp < SIGNAL_WINDOW_MS);
      const taskSignals = valid.filter(s => s.taskId === taskId);
      if (
        canShowIntervention(taskId, 'personalized') &&
        taskSignals.length >= DEFAULT_PERSONALIZATION_RULE.signalCountThreshold
      ) {
        // Use setTimeout to escape the setSignals updater (no state-in-state)
        setTimeout(() => showPersonalizedNudge(taskId, 'nudge'), 0);
      }
      return valid;
    });
  }, [canShowIntervention, showPersonalizedNudge]);

  // ─── React to low cognitive load during active task pages ─────────────────
  useEffect(() => {
    const prev = prevEyeLoad.current;
    prevEyeLoad.current = eyeCognitiveLoad;

    const changed = prev.level !== eyeCognitiveLoad.level || prev.score !== eyeCognitiveLoad.score;
    if (!changed) return;

    const score = eyeCognitiveLoad.score;
    const { lowLoadTriggerScore, highLoadSuppressScore } = DEFAULT_PERSONALIZATION_RULE.eye;

    if (score <= lowLoadTriggerScore) {
      // Low cognitive load: user is on autopilot — gentle nudge
      ['T1', 'T2', 'T3'].forEach(taskId => {
        addSignal('eye_low_load', score, taskId);
      });
      logEvent('EYE', 'cognitive_load_signal', 'low', 'eye-low-load', {
        cognitive_load_score: score,
        trigger: 'low_load_nudge',
      });
    } else if (score >= highLoadSuppressScore) {
      // High cognitive load: user is actively reading — do not interrupt
      logEvent('EYE', 'cognitive_load_signal', 'high', 'eye-high-load-suppress', {
        cognitive_load_score: score,
        trigger: 'suppressed',
      });
    }
    // Moderate range: no action
  }, [eyeCognitiveLoad, addSignal, logEvent]);

  // ─── Temporal / blocking intervention (click gate) ───────────────────────
  const checkIntervention = useCallback((taskId, triggerType, onContinue) => {
    const temporalConfig = getInterventionConfig(taskId, 'temporal');
    if (
      triggerType === 'click' &&
      temporalConfig &&
      canShowIntervention(taskId, 'temporal') &&
      !activeInterventions[`${taskId}-temporal`]
    ) {
      setActiveInterventions(prev => ({
        ...prev,
        [`${taskId}-temporal`]: { type: 'temporal', taskId, visible: true, onComplete: onContinue },
      }));
      logIntervention(taskId, 'temporal', triggerType, 'triggered');
      return false;
    }
    return true;
  }, [canShowIntervention, activeInterventions, logIntervention]);

  // ─── Dismiss any intervention ─────────────────────────────────────────────
  const dismissIntervention = useCallback((key, result) => {
    const intervention = activeInterventions[key];
    if (!intervention) return;
    logIntervention(intervention.taskId, intervention.type, 'user_dismiss', result);
    setActiveInterventions(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (intervention.onComplete && result === 'followed') {
      intervention.onComplete();
    }
  }, [activeInterventions, logIntervention]);

  // ─── Context value ────────────────────────────────────────────────────────
  const value = useMemo(() => ({
    // State
    activeInterventions,
    eyeCognitiveLoad,
    interventionLevel,
    // Guards
    canShowIntervention,
    // Physiological
    submitEyeSignal,
    addSignal,
    // Behavioural tracking
    markProductViewed,
    wasProductViewed,
    markPriceBreakdownOpened,
    wasPriceBreakdownOpened,
    // Behavioural triggers
    checkAddWithoutRead,
    checkCartReviewedBeforeCheckout,
    checkSubscriptionReadBeforeAccept,
    // Temporal/click gate
    checkIntervention,
    // Dismiss
    dismissIntervention,
    // Logging
    logIntervention,
    // Direct show (for advanced use)
    showPersonalizedNudge,
  }), [
    activeInterventions,
    eyeCognitiveLoad,
    interventionLevel,
    canShowIntervention,
    submitEyeSignal,
    addSignal,
    markProductViewed,
    wasProductViewed,
    markPriceBreakdownOpened,
    wasPriceBreakdownOpened,
    checkAddWithoutRead,
    checkCartReviewedBeforeCheckout,
    checkSubscriptionReadBeforeAccept,
    checkIntervention,
    dismissIntervention,
    logIntervention,
    showPersonalizedNudge,
  ]);

  return (
    <InterventionContext.Provider value={value}>
      {children}
    </InterventionContext.Provider>
  );
};
