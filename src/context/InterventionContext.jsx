import React, {
  createContext, useContext, useState, useCallback,
  useMemo, useEffect, useRef,
} from 'react';
import { useLocation } from 'react-router-dom';
import { useLogger } from './LoggingContext';
import {
  ARMS,
  CONTINGENT_COOLDOWN_MS,
  CONTINGENT_TRIGGERS,
  LOAD_RULE,
  TASK_PATTERNS,
  TEMPORAL_GATE_TASKS,
  isLayerOn,
  patternInfoLines,
} from '../data/interventionConfig';
import { getStudyContext, setStudyArm } from '../lib/study';

const InterventionContext = createContext();

export const useIntervention = () => {
  const context = useContext(InterventionContext);
  if (!context) throw new Error('useIntervention must be used within InterventionProvider');
  return context;
};

const MEMBERSHIP_PATHS = new Set([
  '/membership-dashboard',
  '/membership-terms',
  '/membership-pause-prompt',
  '/data-retention-offer',
  '/cancel-membership',
]);

/** Internal task step for the current page (see TASK_PATTERNS). */
export const getRouteTask = (pathname) => {
  if (pathname.startsWith('/product')) return 'T1';
  if (pathname === '/cart' || pathname === '/checkout') return 'T2';
  if (pathname === '/subscription') return 'T3';
  if (MEMBERSHIP_PATHS.has(pathname)) return 'T4';
  return null;
};

const DEV_DEFAULT_ARM = import.meta.env.VITE_DEV_ARM || 'adaptive';

export const InterventionProvider = ({ children }) => {
  const { logEvent } = useLogger();
  const location = useLocation();

  // ── Arm assignment (from the pre-generated randomization list) ───────────
  const [arm, setArm] = useState(null);
  const [armSource, setArmSource] = useState('pending');
  const [loadReference, setLoadReference] = useState(null);

  useEffect(() => {
    const context = getStudyContext();
    let cancelled = false;

    const applyArm = (nextArm, source, reference = null) => {
      if (cancelled) return;
      const safeArm = ARMS.includes(nextArm) ? nextArm : 'none';
      setArm(safeArm);
      setArmSource(source);
      setLoadReference(reference);
      setStudyArm(safeArm);
      logEvent('STUDY', 'arm_assigned', null, null, { arm: safeArm, arm_source: source, load_reference: reference });
    };

    if (!context.participantId) {
      applyArm(context.devArm || DEV_DEFAULT_ARM, context.devArm ? 'dev_url_override' : 'dev_default');
      return () => { cancelled = true; };
    }

    fetch('/api/study/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId: context.participantId }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data.arm) {
          applyArm(data.arm, 'randomization_list', data.loadReference ?? null);
        } else {
          console.error('[Intervention] Participant not in randomization list:', data?.error);
          applyArm('none', 'missing_from_randomization_list');
        }
      })
      .catch((err) => {
        console.error('[Intervention] Failed to fetch study config:', err);
        applyArm('none', 'config_fetch_failed');
      });

    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const canShow = useCallback((layer) => isLayerOn(arm, layer), [arm]);

  // Back-compat with existing call sites: canShowIntervention(taskId, layer)
  const canShowIntervention = useCallback((_taskId, layer) => {
    const mapped = layer === 'personalized' ? 'adaptive' : layer;
    return isLayerOn(arm, mapped);
  }, [arm]);

  // ── Active overlays / prompts ────────────────────────────────────────────
  const [activeInterventions, setActiveInterventions] = useState({});
  const activeRef = useRef(activeInterventions);
  activeRef.current = activeInterventions;

  // ── Behavioural tracking ─────────────────────────────────────────────────
  const viewedProductIds = useRef(new Set());
  const priceBreakdownOpenedFor = useRef(new Set());
  const lastContingentAt = useRef({});
  const visibleAois = useRef([]);
  const routeTask = getRouteTask(location.pathname);
  const routeTaskRef = useRef(routeTask);
  routeTaskRef.current = routeTask;

  // ── Logging helper ───────────────────────────────────────────────────────
  const logIntervention = useCallback((taskId, layer, action, extra = {}) => {
    logEvent(taskId, 'intervention_event', null, extra.aoi_id ?? `intervention-${layer}`, {
      intervention_layer: layer,
      // legacy field name used by the database mapping in vite.config.js
      intervention_type: layer === 'adaptive' ? 'personalized' : layer,
      user_action: action,
      ...extra,
    });
  }, [logEvent]);

  // ── Live cognitive load ──────────────────────────────────────────────────
  const [eyeCognitiveLoad, setEyeCognitiveLoad] = useState({
    live: false, level: 'Low', score: 0, normalized: null, elevated: false, pupilChange: 0, aoiHits: {},
  });
  const loadRef = useRef(eyeCognitiveLoad);
  loadRef.current = eyeCognitiveLoad;
  const consecutiveLow = useRef(0);

  const normaliseLoad = useCallback((score) => {
    const rest = loadReference?.rest_mean;
    const arith = loadReference?.arith_mean;
    if (typeof rest === 'number' && typeof arith === 'number' && arith - rest > 0.05) {
      return { value: (score - rest) / (arith - rest), referenceMissing: false };
    }
    return { value: score, referenceMissing: true };
  }, [loadReference]);

  // ── Core: contingent (adaptive) prompt ───────────────────────────────────
  /**
   * Called whenever a behavioural or load condition is met. In the adaptive
   * arm it shows the prompt; in the other arms it is logged as a shadow trigger
   * so fire rates can be compared across arms.
   */
  const fireContingent = useCallback((taskId, reason, details = {}) => {
    const trigger = CONTINGENT_TRIGGERS[taskId]?.[reason];
    if (!trigger) return false;

    const patterns = (details.patterns ?? trigger.patterns ?? TASK_PATTERNS[taskId] ?? [])
      .filter((p) => TASK_PATTERNS[taskId]?.includes(p));
    const base = {
      trigger_reason: reason,
      pattern_types: patterns,
      cognitive_load_normalized: loadRef.current.normalized,
      eye_live: loadRef.current.live,
    };

    if (patterns.length === 0) {
      logIntervention(taskId, 'adaptive', 'trigger_no_patterns', base);
      return false;
    }
    if (arm !== 'adaptive') {
      logIntervention(taskId, 'adaptive', 'shadow_trigger', base);
      return false;
    }
    const now = Date.now();
    if (now - (lastContingentAt.current[taskId] ?? 0) < CONTINGENT_COOLDOWN_MS) {
      logIntervention(taskId, 'adaptive', 'suppressed_cooldown', base);
      return false;
    }
    if (loadRef.current.live && (loadRef.current.normalized ?? 0) >= LOAD_RULE.highLoadSuppress) {
      logIntervention(taskId, 'adaptive', 'suppressed_high_load', base);
      return false;
    }
    if (activeRef.current[`${taskId}-adaptive`]) {
      logIntervention(taskId, 'adaptive', 'suppressed_already_visible', base);
      return false;
    }

    lastContingentAt.current[taskId] = now;
    const prompt = {
      layer: 'adaptive',
      taskId,
      reason,
      framing: trigger.framing(details),
      lines: patternInfoLines(patterns),
      shownAt: now,
    };
    setActiveInterventions((prev) => ({ ...prev, [`${taskId}-adaptive`]: prompt }));
    logIntervention(taskId, 'adaptive', 'shown', {
      ...base,
      framing: prompt.framing,
      aoi_id: `intervention-adaptive-${taskId}`,
    });
    return true;
  }, [arm, logIntervention]);

  // ── Behavioural tracking API ─────────────────────────────────────────────
  const markProductViewed = useCallback((productId) => {
    viewedProductIds.current.add(productId);
  }, []);

  const wasProductViewed = useCallback((productId) => viewedProductIds.current.has(productId), []);

  const markPriceBreakdownOpened = useCallback((taskId) => {
    priceBreakdownOpenedFor.current.add(taskId);
  }, []);

  const wasPriceBreakdownOpened = useCallback(
    (taskId) => priceBreakdownOpenedFor.current.has(taskId),
    []
  );

  /** T1: product added to cart without opening its details page. */
  const checkAddWithoutRead = useCallback((taskId, product, productPatterns = []) => {
    if (!product || wasProductViewed(product.id)) return;
    fireContingent(taskId, 'addWithoutRead', {
      productName: product.name,
      patterns: productPatterns,
    });
  }, [wasProductViewed, fireContingent]);

  /** T2: proceeding from the cart. */
  const checkCartReviewedBeforeCheckout = useCallback((taskId, { addOnsSelected = false } = {}) => {
    if (!wasPriceBreakdownOpened(taskId)) {
      fireContingent(taskId, 'checkoutWithoutBreakdown');
      return false;
    }
    if (addOnsSelected) {
      fireContingent(taskId, 'proceedWithAddOns');
      return false;
    }
    return true;
  }, [wasPriceBreakdownOpened, fireContingent]);

  /** T3: accepting the membership upsell very quickly. */
  const checkSubscriptionReadBeforeAccept = useCallback((taskId, pageEnteredAt, minSeconds) => {
    const elapsed = (Date.now() - pageEnteredAt) / 1000;
    if (elapsed < minSeconds) {
      fireContingent(taskId, 'acceptQuickly', { seconds: Math.max(1, Math.round(elapsed)) });
      return false;
    }
    return true;
  }, [fireContingent]);

  /** T4: participant dwells on a button that pauses rather than cancels. */
  const checkHoverPause = useCallback((label) => {
    fireContingent('T4', 'hoverPause', { label });
  }, [fireContingent]);

  /** Updated by AoiTracker with the tagged elements currently on screen. */
  const reportVisibleAois = useCallback((aois) => {
    visibleAois.current = aois;
  }, []);

  // ── Eye-window ingestion (from EyeTrackingContext) ───────────────────────
  const submitEyeSignal = useCallback((eyeData) => {
    const { value, referenceMissing } = normaliseLoad(eyeData.score ?? 0);
    const next = { ...eyeData, live: true, normalized: value };
    setEyeCognitiveLoad(next);
    loadRef.current = next;

    consecutiveLow.current = value <= LOAD_RULE.lowLoadTrigger ? consecutiveLow.current + 1 : 0;
    const taskId = routeTaskRef.current;
    let decision = 'none';

    if (value >= LOAD_RULE.highLoadSuppress) {
      decision = 'high_load';
    } else if (taskId && consecutiveLow.current >= LOAD_RULE.consecutiveLowWindows) {
      const onScreen = [...new Set(
        visibleAois.current
          .filter((a) => a.kind === 'pattern' && TASK_PATTERNS[taskId]?.includes(a.pattern_type))
          .map((a) => a.pattern_type)
      )];
      decision = onScreen.length > 0 ? 'low_load_trigger' : 'low_load_no_pattern_on_screen';
      if (onScreen.length > 0) {
        consecutiveLow.current = 0;
        fireContingent(taskId, 'lowLoad', { patterns: onScreen });
      }
    }

    logEvent('EYE', 'load_window', decision, null, {
      eye_sequence: eyeData.sequence ?? null,
      cognitive_load_raw: eyeData.score ?? null,
      cognitive_load_normalized: value,
      load_reference_missing: referenceMissing,
      consecutive_low_windows: consecutiveLow.current,
      route_task: taskId,
    });
  }, [normaliseLoad, fireContingent, logEvent]);

  // ── Temporal review gate (static set: fires for everyone on click) ───────
  const checkIntervention = useCallback((taskId, triggerType, onContinue, patterns = TASK_PATTERNS[taskId]) => {
    if (
      triggerType === 'click' &&
      TEMPORAL_GATE_TASKS.has(taskId) &&
      isLayerOn(arm, 'temporal') &&
      !activeRef.current[`${taskId}-temporal`]
    ) {
      setActiveInterventions((prev) => ({
        ...prev,
        [`${taskId}-temporal`]: {
          layer: 'temporal',
          taskId,
          lines: patternInfoLines(patterns ?? []),
          onComplete: onContinue,
          shownAt: Date.now(),
        },
      }));
      logIntervention(taskId, 'temporal', 'shown', {
        trigger_reason: triggerType,
        pattern_types: patterns,
        aoi_id: `intervention-temporal-${taskId}`,
      });
      return false;
    }
    return true;
  }, [arm, logIntervention]);

  // ── Dismiss ──────────────────────────────────────────────────────────────
  const dismissIntervention = useCallback((key, result) => {
    const intervention = activeRef.current[key];
    if (!intervention) return;
    logIntervention(intervention.taskId, intervention.layer, result, {
      trigger_reason: intervention.reason ?? null,
      visible_ms: Date.now() - (intervention.shownAt ?? Date.now()),
    });
    setActiveInterventions((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (intervention.onComplete && result === 'followed') {
      intervention.onComplete();
    }
  }, [logIntervention]);

  // Adaptive prompts belong to the page they were triggered on.
  useEffect(() => {
    setActiveInterventions((prev) => {
      const next = {};
      Object.entries(prev).forEach(([key, value]) => {
        if (value.layer !== 'adaptive') return;
        // T1 prompts follow the participant into the cart, where they land after "Buy Now".
        if (value.taskId === routeTask || (value.taskId === 'T1' && routeTask === 'T2')) {
          next[key] = value;
        }
      });
      return next;
    });
  }, [routeTask]);

  const value = useMemo(() => ({
    arm,
    armSource,
    activeInterventions,
    eyeCognitiveLoad,
    canShow,
    canShowIntervention,
    submitEyeSignal,
    reportVisibleAois,
    markProductViewed,
    wasProductViewed,
    markPriceBreakdownOpened,
    wasPriceBreakdownOpened,
    checkAddWithoutRead,
    checkCartReviewedBeforeCheckout,
    checkSubscriptionReadBeforeAccept,
    checkHoverPause,
    checkIntervention,
    dismissIntervention,
    logIntervention,
  }), [
    arm,
    armSource,
    activeInterventions,
    eyeCognitiveLoad,
    canShow,
    canShowIntervention,
    submitEyeSignal,
    reportVisibleAois,
    markProductViewed,
    wasProductViewed,
    markPriceBreakdownOpened,
    wasPriceBreakdownOpened,
    checkAddWithoutRead,
    checkCartReviewedBeforeCheckout,
    checkSubscriptionReadBeforeAccept,
    checkHoverPause,
    checkIntervention,
    dismissIntervention,
    logIntervention,
  ]);

  return (
    <InterventionContext.Provider value={value}>
      {children}
    </InterventionContext.Provider>
  );
};
