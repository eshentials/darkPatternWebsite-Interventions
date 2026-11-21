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
  FEEDBACK,
  FEEDBACK_VISIBLE_MS,
  GAZE_RULE,
  LOAD_RULE,
  NEUTRAL_FRAMING,
  PATTERN_INFO,
  SELF_CHECK,
  TASK_PATTERNS,
  isAided,
  isLayerOn,
  patternInfoLines,
} from '../data/interventionConfig';
import { getScreenGeometry, getStudyContext, setStudyArm } from '../lib/study';

/*
 * Delivery model (equal dose; see interventionConfig.js and study/DESIGN.md)
 *
 * Every tactic's message is delivered ONCE per task in both aided arms (each
 * tactic belongs to one task, so this is once per session):
 *   static   → on the first page where the tactic appears, at page load
 *              (TacticPanel). Later pages show only its numbered markers.
 *   adaptive → when a behavioural / load trigger names it; otherwise at the
 *              task's decision moment (fallback) for every tactic the
 *              participant has met in that task: the add-to-cart click,
 *              inside the self-check at checkout and on the membership
 *              choice, and after a fixed time on cancellation pages.
 * Pilot PILOT03 showed that counting per page gave the static arm more
 * messages (a tactic on two pages was shown twice); per task keeps it equal.
 */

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

  const armRef = useRef(arm);
  armRef.current = arm;
  const canShow = useCallback((layer) => isLayerOn(arm, layer), [arm]);

  // ── Active prompts, feedback and self-check ──────────────────────────────
  // Keys: `${taskId}-adaptive`, `feedback`, `${taskId}-gate`
  const [activeInterventions, setActiveInterventions] = useState({});
  const activeRef = useRef(activeInterventions);
  activeRef.current = activeInterventions;

  // ── Page state ───────────────────────────────────────────────────────────
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname; // set during render, before child effects run
  const routeTask = getRouteTask(location.pathname);
  const routeTaskRef = useRef(routeTask);
  routeTaskRef.current = routeTask;

  const delivered = useRef(new Set());          // tactics delivered this session (once per task)
  const firstShownOn = useRef(new Map());        // tactic → pathname where it was delivered
  const encountered = useRef(new Set());         // tactics on any page the participant has opened
  const [deliveredVersion, setDeliveredVersion] = useState(0);
  const pagePatternsById = useRef(new Map()); // registration id → { path, patterns }

  // ── Behavioural tracking ─────────────────────────────────────────────────
  const viewedProductIds = useRef(new Set());
  const priceBreakdownOpenedFor = useRef(new Set());
  const lastContingentAt = useRef({});
  const visibleAois = useRef([]);
  const feedbackTimer = useRef(null);
  // Gaze on tagged pattern elements, per page (reset on navigation).
  //   firstSeen[aoiId]: when the element first appeared on screen (epoch ms)
  //   dwell[aoiId]:     ms of valid gaze inside its widened box since then
  //   validMs[aoiId]:   ms of valid gaze anywhere since then
  const newGazePage = () => ({ firstSeen: {}, dwell: {}, validMs: {}, pattern: {}, checked: new Set() });
  const gazePage = useRef(newGazePage());
  const gazeFeed = useRef({ lastMs: 0, live: false, validFraction: 0 });

  // ── Logging helper ───────────────────────────────────────────────────────
  const logIntervention = useCallback((taskId, layer, action, extra = {}) => {
    logEvent(taskId, 'intervention_event', null, extra.aoi_id ?? `intervention-${layer}`, {
      intervention_layer: layer,
      // legacy field name used by the database mapping in vite.config.js
      intervention_type: layer === 'adaptive' ? 'personalized' : layer,
      user_action: action,
      page: pathnameRef.current,
      ...extra,
    });
  }, [logEvent]);

  // ── Delivery bookkeeping ─────────────────────────────────────────────────
  const deliveredSet = () => delivered.current;

  const isDelivered = useCallback((pattern) => delivered.current.has(pattern), [deliveredVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  /** True for a tactic whose message was delivered on the current page. */
  const shownOnThisPage = useCallback(
    (pattern) => firstShownOn.current.get(pattern) === pathnameRef.current,
    [deliveredVersion], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const undelivered = (patterns) => {
    const set = deliveredSet();
    return [...new Set(patterns)].filter((p) => PATTERN_INFO[p] && !set.has(p));
  };

  /** Records a delivery; returns the patterns that were newly delivered. */
  const markDelivered = useCallback((taskId, layer, patterns, meta = {}) => {
    const fresh = undelivered(patterns);
    if (fresh.length === 0) return [];
    const set = deliveredSet();
    fresh.forEach((p) => { set.add(p); firstShownOn.current.set(p, pathnameRef.current); });
    setDeliveredVersion((v) => v + 1);
    logIntervention(taskId, layer, 'shown', {
      pattern_types: fresh,
      delivery: meta.delivery ?? null,
      trigger_reason: meta.reason ?? null,
      framing: meta.framing ?? null,
      placement: meta.placement ?? null,
      cognitive_load_normalized: loadRef.current?.normalized ?? null,
      eye_window_valid: meta.eye_window_valid ?? loadRef.current?.valid ?? null,
      gaze_dwell_ms: meta.gaze_dwell_ms ?? null,
      aoi_id: `intervention-${layer}-${taskId}`,
    });
    return fresh;
  }, [logIntervention]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Pages declare which tactics they contain (in every arm). */
  const registerPagePatterns = useCallback((id, patterns) => {
    pagePatternsById.current.set(id, { path: pathnameRef.current, patterns });
    patterns.forEach((p) => encountered.current.add(p));
  }, []);
  const unregisterPagePatterns = useCallback((id) => {
    pagePatternsById.current.delete(id);
  }, []);
  /** Tactics of this task the participant has met on any page so far. */
  const pagePatterns = (taskId) =>
    [...encountered.current].filter((p) => TASK_PATTERNS[taskId]?.includes(p));

  /** Static arm: a TacticPanel mounted. */
  const deliverStatic = useCallback((taskId, patterns, placement) => {
    if (armRef.current !== 'static') return [];
    return markDelivered(taskId, 'static', patterns, { delivery: 'page_load', placement });
  }, [markDelivered]);

  // ── Live cognitive load ──────────────────────────────────────────────────
  const [eyeCognitiveLoad, setEyeCognitiveLoad] = useState({
    live: false, valid: null, level: 'Low', score: null, normalized: null, elevated: false, pupilChange: 0, aoiHits: {},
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

  // ── Adaptive prompts ─────────────────────────────────────────────────────
  /** Shows (or extends) the adaptive prompt for a task step. */
  const showAdaptivePrompt = (taskId, framing, patterns, meta) => {
    const fresh = markDelivered(taskId, 'adaptive', patterns, { ...meta, framing });
    if (fresh.length === 0) return false;
    const key = `${taskId}-adaptive`;
    setActiveInterventions((prev) => {
      const existing = prev[key];
      const lines = patternInfoLines([...(existing?.lines.map((l) => l.pattern) ?? []), ...fresh]);
      return {
        ...prev,
        [key]: {
          layer: 'adaptive',
          taskId,
          reason: existing?.reason ?? meta.reason,
          framing: existing?.framing ?? framing,
          lines,
          shownAt: existing?.shownAt ?? Date.now(),
        },
      };
    });
    return true;
  };

  /**
   * A behavioural or load condition was met. Adaptive arm: show the prompt for
   * the named tactics not yet delivered on this page. Other arms: log it as a
   * shadow trigger, so fire rates can be compared across arms.
   */
  const fireContingent = useCallback((taskId, reason, details = {}) => {
    const trigger = CONTINGENT_TRIGGERS[taskId]?.[reason];
    const framing = (reason === 'lowLoad' || reason === 'patternUnseen') ? NEUTRAL_FRAMING : trigger?.framing(details);
    if (!framing) return false;

    const named = (details.patterns ?? trigger?.patterns ?? TASK_PATTERNS[taskId] ?? [])
      .filter((p) => TASK_PATTERNS[taskId]?.includes(p));
    const base = {
      trigger_reason: reason,
      pattern_types: named,
      cognitive_load_normalized: loadRef.current.normalized,
      eye_live: loadRef.current.live,
      eye_window_valid: loadRef.current.valid ?? null,
      // Human-marker evidence at the moment of every trigger (all arms), for RQ1.
      gaze_live: gazeFeed.current.live,
      gaze_dwell_ms: dwellByPattern(named),
    };

    if (named.length === 0) {
      logIntervention(taskId, 'adaptive', 'trigger_no_patterns', base);
      return false;
    }
    if (armRef.current !== 'adaptive') {
      logIntervention(taskId, 'adaptive', 'shadow_trigger', base);
      return false;
    }
    if (undelivered(named).length === 0) {
      logIntervention(taskId, 'adaptive', 'suppressed_already_delivered', base);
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
    lastContingentAt.current[taskId] = now;
    return showAdaptivePrompt(taskId, framing, named, {
      delivery: 'trigger', reason, gaze_dwell_ms: base.gaze_dwell_ms, eye_window_valid: base.eye_window_valid,
    });
  }, [logIntervention]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Equal-dose fallback (adaptive arm): deliver every tactic on this page that
   * has not been delivered yet. Never suppressed by cooldown or load.
   */
  const deliverFallback = useCallback((taskId, reason) => {
    if (armRef.current !== 'adaptive') return false;
    const remaining = undelivered(pagePatterns(taskId));
    if (remaining.length === 0) return false;
    return showAdaptivePrompt(taskId, NEUTRAL_FRAMING, remaining, { delivery: 'fallback', reason });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  /** T1: pointer resting on "Buy Now" for a product whose details were never opened. */
  const checkHoverBuy = useCallback((product, productPatterns = []) => {
    if (!product || wasProductViewed(product.id) || productPatterns.length === 0) return;
    fireContingent('T1', 'hoverBuyWithoutRead', { patterns: productPatterns });
  }, [wasProductViewed, fireContingent]);

  /** T1 decision: product added to the cart. Trigger if unread, then the fallback. */
  const checkAddWithoutRead = useCallback((taskId, product, productPatterns = []) => {
    if (product && !wasProductViewed(product.id) && productPatterns.length > 0) {
      fireContingent(taskId, 'addWithoutRead', { productName: product.name, patterns: productPatterns });
    }
    deliverFallback(taskId, 'add_to_cart');
  }, [wasProductViewed, fireContingent, deliverFallback]);

  /** T2: proceeding from the cart (call before openSelfCheck). */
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

  /** T3: accepting the membership upsell very quickly (call before openSelfCheck). */
  const checkSubscriptionReadBeforeAccept = useCallback((taskId, pageEnteredAt, minSeconds) => {
    const elapsed = (Date.now() - pageEnteredAt) / 1000;
    if (elapsed < minSeconds) {
      fireContingent(taskId, 'acceptQuickly', { seconds: Math.max(1, Math.round(elapsed)) });
      return false;
    }
    return true;
  }, [fireContingent]);

  /** T4: pointer resting on a button that pauses rather than cancels. */
  const checkHoverPause = useCallback((label) => {
    fireContingent('T4', 'hoverPause', { label });
  }, [fireContingent]);

  /** Updated by AoiTracker with the tagged elements currently on screen. */
  const reportVisibleAois = useCallback((aois) => {
    visibleAois.current = aois;
    const g = gazePage.current;
    const now = Date.now();
    aois.forEach((a) => {
      if (a.kind !== 'pattern') return;
      if (g.firstSeen[a.id] === undefined) {
        g.firstSeen[a.id] = now;
        g.dwell[a.id] = 0;
        g.validMs[a.id] = 0;
      }
      g.pattern[a.id] = a.pattern_type;
    });
  }, []);

  /** Total gaze dwell (ms) on this page per pattern type, over its tagged elements. */
  const dwellByPattern = (patterns) => {
    const g = gazePage.current;
    const out = {};
    patterns.forEach((p) => { out[p] = 0; });
    Object.entries(g.dwell).forEach(([id, ms]) => {
      const p = g.pattern[id];
      if (p in out) out[p] += Math.round(ms);
    });
    return out;
  };

  useEffect(() => {
    gazePage.current = newGazePage();
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Self-check at decision clicks (both aided arms) ──────────────────────
  /**
   * Returns true when the caller may proceed immediately (none arm / no check
   * for this step). Otherwise opens the self-check and calls onContinue later.
   * In the adaptive arm, tactics not yet delivered on this page are delivered
   * now and shown inside the self-check (the fallback).
   */
  const openSelfCheck = useCallback((taskId, onContinue, decision) => {
    const check = SELF_CHECK[taskId];
    if (!check || !isLayerOn(armRef.current, 'selfCheck')) return true;
    if (activeRef.current[`${taskId}-gate`]) return false;
    deliverFallback(taskId, 'decision');
    setActiveInterventions((prev) => ({
      ...prev,
      [`${taskId}-gate`]: { layer: 'selfcheck', taskId, check, decision, onContinue, shownAt: Date.now() },
    }));
    logIntervention(taskId, 'selfcheck', 'shown', {
      decision: decision ?? null,
      pattern_types: check.items.map((i) => i.pattern),
      aoi_id: `intervention-selfcheck-${taskId}`,
    });
    return false;
  }, [logIntervention, deliverFallback]);

  const closeSelfCheck = useCallback((taskId, result, ticks = {}) => {
    const gate = activeRef.current[`${taskId}-gate`];
    if (!gate) return;
    logIntervention(taskId, 'selfcheck', result, {
      decision: gate.decision ?? null,
      ticks,
      ticked_count: Object.values(ticks).filter(Boolean).length,
      visible_ms: Date.now() - gate.shownAt,
    });
    setActiveInterventions((prev) => {
      const next = { ...prev };
      delete next[`${taskId}-gate`];
      // The prompt was shown inside the self-check; drop it either way so a
      // later self-check does not repeat a sentence that may no longer be true.
      delete next[`${taskId}-adaptive`];
      return next;
    });
    if (result === 'continue') gate.onContinue?.();
  }, [logIntervention]);

  // ── Positive feedback (adaptive arm only) ────────────────────────────────
  const giveFeedback = useCallback((kind, details = {}) => {
    const def = FEEDBACK[kind];
    if (!def) return;
    const taskId = routeTaskRef.current ?? 'T?';
    const framing = def.framing(details);
    if (armRef.current !== 'adaptive') {
      logIntervention(taskId, 'feedback', 'shadow_feedback', { feedback_kind: kind, pattern_types: [def.pattern] });
      return;
    }
    const info = PATTERN_INFO[def.pattern];
    clearTimeout(feedbackTimer.current);
    setActiveInterventions((prev) => ({
      ...prev,
      feedback: { layer: 'feedback', taskId, kind, framing, rule: info.rule, pattern: def.pattern, shownAt: Date.now() },
    }));
    logIntervention(taskId, 'feedback', 'shown', {
      feedback_kind: kind,
      framing,
      pattern_types: [def.pattern],
      aoi_id: 'intervention-feedback',
    });
    feedbackTimer.current = setTimeout(() => {
      setActiveInterventions((prev) => {
        const next = { ...prev };
        delete next.feedback;
        return next;
      });
    }, FEEDBACK_VISIBLE_MS);
  }, [logIntervention]);

  useEffect(() => () => clearTimeout(feedbackTimer.current), []);

  // ── Eye-window ingestion (from EyeTrackingContext) ───────────────────────
  const submitEyeSignal = useCallback((eyeData) => {
    if (eyeData.valid === false || typeof eyeData.score !== 'number') {
      // Tracking lost: no load estimate. Not "low" (the old behaviour gave such
      // windows exactly 0.15 and fired low-load prompts on missing data), and
      // not "high" either, so it neither triggers nor suppresses.
      const next = { ...eyeData, live: false, valid: false, normalized: null };
      setEyeCognitiveLoad(next);
      loadRef.current = next;
      consecutiveLow.current = 0;
      logEvent('EYE', 'load_window', 'invalid_window', null, {
        eye_sequence: eyeData.sequence ?? null,
        eye_epoch_ms: eyeData.epochMs ?? null,
        pupil_valid_fraction: eyeData.validFraction ?? null,
        cognitive_load_raw: null,
        cognitive_load_normalized: null,
        consecutive_low_windows: 0,
        route_task: routeTaskRef.current,
      });
      return;
    }

    const { value, referenceMissing } = normaliseLoad(eyeData.score);
    const next = { ...eyeData, live: true, valid: true, normalized: value };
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
      eye_epoch_ms: eyeData.epochMs ?? null,
      pupil_valid_fraction: eyeData.validFraction ?? null,
      cognitive_load_raw: eyeData.score ?? null,
      cognitive_load_normalized: value,
      load_reference_missing: referenceMissing,
      consecutive_low_windows: consecutiveLow.current,
      route_task: taskId,
    });
  }, [normaliseLoad, fireContingent, logEvent]);

  // ── Raw gaze ingestion (from EyeTrackingContext, every 0.5 s) ────────────
  /**
   * samples: [epoch_ms, x, y, gaze_valid, pupil_mm] with x, y as screen
   * fractions (the same frame as the AOI boxes from collectAois).
   */
  const submitGazeSamples = useCallback((samples, meta = {}) => {
    const feed = gazeFeed.current;
    feed.live = !meta.stale && samples.length > 0;
    feed.validFraction = meta.gazeValidFraction ?? 0;
    const g = gazePage.current;
    const ids = Object.keys(g.firstSeen);

    samples.forEach(([ms, x, y, valid]) => {
      if (ms <= feed.lastMs) return;
      feed.lastMs = ms;
      if (!valid || x === null || y === null) return;
      ids.forEach((id) => {
        if (ms < g.firstSeen[id]) return;
        g.validMs[id] += GAZE_RULE.sampleMs;
        const a = visibleAois.current.find((v) => v.id === id);
        if (!a) return;
        if (
          x >= a.x - GAZE_RULE.marginX && x <= a.x + a.width + GAZE_RULE.marginX &&
          y >= a.y - GAZE_RULE.marginY && y <= a.y + a.height + GAZE_RULE.marginY
        ) {
          g.dwell[id] += GAZE_RULE.sampleMs;
        }
      });
    });

    const taskId = routeTaskRef.current;
    if (!taskId || GAZE_RULE.excludePaths.includes(pathnameRef.current)) return;
    // Element boxes and gaze share the screen's frame only when the shop fills
    // the screen; otherwise browser chrome shifts the boxes. Pause the rule and
    // log it once per page (audit item 17).
    if (!getScreenGeometry().fullscreen) {
      if (!g.notFullscreenLogged) {
        g.notFullscreenLogged = true;
        logEvent('EYE', 'gaze_check', 'skipped_not_fullscreen', null, { route_task: taskId, geometry: getScreenGeometry() });
      }
      return;
    }
    const now = Date.now();
    const due = visibleAois.current.filter((a) =>
      a.kind === 'pattern' &&
      TASK_PATTERNS[taskId]?.includes(a.pattern_type) &&
      !g.checked.has(a.id) &&
      g.firstSeen[a.id] !== undefined &&
      now - g.firstSeen[a.id] >= GAZE_RULE.minExposureMs);
    if (due.length === 0) return;

    const checks = [];
    due.forEach((a) => {
      const exposure = now - g.firstSeen[a.id];
      const validShare = g.validMs[a.id] / exposure;
      if (validShare < GAZE_RULE.minValidFraction) return; // not enough gaze yet: decide later
      g.checked.add(a.id);
      checks.push({ aoi_id: a.id, pattern_type: a.pattern_type, exposure_ms: exposure,
        valid_share: Math.min(1, Math.round(validShare * 100) / 100), dwell_ms: Math.round(g.dwell[a.id]) });
    });
    if (checks.length === 0) return;

    // A pattern counts as seen if any of its elements on this page was looked at.
    const dwell = dwellByPattern([...new Set(checks.map((c) => c.pattern_type))]);
    const unseen = Object.keys(dwell).filter((p) => dwell[p] < GAZE_RULE.noticedDwellMs);
    logEvent('EYE', 'gaze_check', unseen.length > 0 ? 'pattern_unseen' : 'pattern_seen', null, {
      route_task: taskId,
      checks,
      dwell_by_pattern_ms: dwell,
      unseen_patterns: unseen,
    });
    if (unseen.length > 0) fireContingent(taskId, 'patternUnseen', { patterns: unseen });
  }, [fireContingent, logEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Dismiss / engagement ─────────────────────────────────────────────────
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
  }, [logIntervention]);

  /** Pointer dwell on a message (both arms): engagement measure. */
  const logMessageHover = useCallback((taskId, layer, patterns, ms) => {
    if (ms < 150) return;
    logIntervention(taskId, layer, 'hover', { pattern_types: patterns, hover_ms: Math.round(ms) });
  }, [logIntervention]);

  // Prompts and the self-check belong to the page they were opened on.
  useEffect(() => {
    setActiveInterventions((prev) => {
      const next = {};
      Object.entries(prev).forEach(([key, value]) => {
        if (value.layer === 'feedback') next[key] = value; // feedback may follow a navigation
        // T1 prompts follow the participant into the cart, where they land after "Buy Now".
        if (value.layer === 'adaptive' && (value.taskId === routeTask || (value.taskId === 'T1' && routeTask === 'T2'))) {
          next[key] = value;
        }
      });
      return next;
    });
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({
    arm,
    armSource,
    aided: isAided(arm),
    activeInterventions,
    eyeCognitiveLoad,
    canShow,
    isDelivered,
    shownOnThisPage,
    deliveredVersion,
    registerPagePatterns,
    unregisterPagePatterns,
    deliverStatic,
    deliverFallback,
    submitEyeSignal,
    submitGazeSamples,
    reportVisibleAois,
    markProductViewed,
    wasProductViewed,
    markPriceBreakdownOpened,
    wasPriceBreakdownOpened,
    checkHoverBuy,
    checkAddWithoutRead,
    checkCartReviewedBeforeCheckout,
    checkSubscriptionReadBeforeAccept,
    checkHoverPause,
    openSelfCheck,
    closeSelfCheck,
    giveFeedback,
    dismissIntervention,
    logMessageHover,
    logIntervention,
  }), [
    arm,
    armSource,
    activeInterventions,
    eyeCognitiveLoad,
    canShow,
    isDelivered,
    shownOnThisPage,
    deliveredVersion,
    registerPagePatterns,
    unregisterPagePatterns,
    deliverStatic,
    deliverFallback,
    submitEyeSignal,
    submitGazeSamples,
    reportVisibleAois,
    markProductViewed,
    wasProductViewed,
    markPriceBreakdownOpened,
    wasPriceBreakdownOpened,
    checkHoverBuy,
    checkAddWithoutRead,
    checkCartReviewedBeforeCheckout,
    checkSubscriptionReadBeforeAccept,
    checkHoverPause,
    openSelfCheck,
    closeSelfCheck,
    giveFeedback,
    dismissIntervention,
    logMessageHover,
    logIntervention,
  ]);

  return (
    <InterventionContext.Provider value={value}>
      {children}
    </InterventionContext.Provider>
  );
};
