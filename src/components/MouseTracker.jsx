import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useLogger } from '../context/LoggingContext';

/**
 * Mouse tracking for the study. Replaces the hBand heart-rate band.
 *
 * The rule base (thresholds, definitions and sources) is in
 * study/MOUSE_RULES.md. Every constant below has a rule number there;
 * change both together. Keep this file identical across the three site repos.
 *
 * Raw cursor samples stay in memory. Only these summary events are logged:
 *   mouse_hover       R2  dwell on a tagged element (pattern / option / intervention)
 *   mouse_idle        R4  a pause in movement of IDLE_MS or more
 *   mouse_decision    R3  the final reach before a click, with curvature measures
 *   mouse_window      R5  activity summary every WINDOW_MS
 * All coordinates are page pixels (scroll included), so a path stays correct
 * if the page scrolls during it.
 */

// ── Rule constants (see study/MOUSE_RULES.md) ───────────────────────────────
const SAMPLE_MS = 20;            // R1  ≤ 50 Hz
const BUFFER_MS = 10_000;        // R1  samples kept in memory
const HOVER_MIN_MS = 100;        // R2  shorter = cursor passing through
const HOVER_CONSIDER_MS = 400;   // R2  ≥ this = considered (same as the adaptive hover trigger)
const ONSET_PAUSE_MS = 1000;     // R3  a pause this long marks the start of the final reach
const REACH_MAX_MS = 5000;       // R3  longest reach kept
const HESITATION_MS = 300;       // R3  pause inside a reach counted as a hesitation
const MIN_REACH_PX = 50;         // R3  shorter reach → not scored
const MIN_REACH_POINTS = 5;      // R3
const FLIP_HYSTERESIS_PX = 10;   // R3  movement needed before a direction reversal counts
const DIRECT_MAD_RATIO = 0.10;   // R3  classification
const CURVED_MAD_RATIO = 0.25;   // R3
const CHANGE_MIND_FLIPS = 3;     // R3
const COMPETITOR_MIN_MS = 100;   // R3  entering the other option for ≥ this = attraction
const IDLE_MS = 2000;            // R4
const DISENGAGED_MS = 30_000;    // R4
const WINDOW_MS = 5000;          // R5  same length as the eye-tracker load windows
const MAX_LOGGED_POINTS = 40;    // R3  path down-sampled for plots

const CLICKABLE = 'button, a, input, select, label, [role="button"], [data-option-role]';

const aoiInfo = (el) => {
  const node = el?.closest?.('[data-aoi-id]');
  if (!node) return null;
  return {
    aoi_id: node.dataset.aoiId,
    pattern_type: node.dataset.patternType ?? null,
    option_role: node.dataset.optionRole ?? null,
    intervention_type: node.dataset.interventionType ?? null,
    node,
  };
};

const pageRect = (node) => {
  const r = node.getBoundingClientRect();
  return { left: r.left + window.scrollX, top: r.top + window.scrollY, right: r.right + window.scrollX, bottom: r.bottom + window.scrollY };
};
const inside = (p, r) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

/** Counts direction reversals on one axis, ignoring wobble below the hysteresis. */
const countFlips = (values) => {
  let flips = 0; let dir = 0; let extreme = values[0];
  for (const v of values.slice(1)) {
    const d = v - extreme;
    if (dir >= 0 && v > extreme) { extreme = v; if (dir === 0 && d >= FLIP_HYSTERESIS_PX) dir = 1; continue; }
    if (dir <= 0 && v < extreme) { extreme = v; if (dir === 0 && -d >= FLIP_HYSTERESIS_PX) dir = -1; continue; }
    if (dir === 1 && extreme - v >= FLIP_HYSTERESIS_PX) { flips += 1; dir = -1; extreme = v; }
    else if (dir === -1 && v - extreme >= FLIP_HYSTERESIS_PX) { flips += 1; dir = 1; extreme = v; }
  }
  return flips;
};

/** R3: curvature and timing measures of the final reach before a click. */
export const analyseReach = (samples, clickT, competitorRects = []) => {
  // Walk back from the click to the last long pause (movement onset of the final reach).
  let start = samples.length - 1;
  while (start > 0) {
    const gap = samples[start].t - samples[start - 1].t;
    if (gap >= ONSET_PAUSE_MS || clickT - samples[start - 1].t > REACH_MAX_MS) break;
    start -= 1;
  }
  const pts = samples.slice(start);
  const base = { n_points: pts.length };
  if (pts.length < MIN_REACH_POINTS) return { ...base, scorable: false, reason: 'too_few_points' };
  const a = pts[0]; const b = pts[pts.length - 1];
  const dx = b.x - a.x; const dy = b.y - a.y;
  const straight = Math.hypot(dx, dy);
  if (straight < MIN_REACH_PX) return { ...base, scorable: false, reason: 'too_short', straight_px: Math.round(straight) };

  let path = 0; let mad = 0; let area = 0; let peak = 0; let hesitations = 0; let hesitationMs = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const dev = ((p.x - a.x) * dy - (p.y - a.y) * dx) / straight; // signed perpendicular distance
    if (Math.abs(dev) > Math.abs(mad)) mad = dev;
    if (i > 0) {
      const q = pts[i - 1];
      const seg = Math.hypot(p.x - q.x, p.y - q.y);
      const dt = p.t - q.t;
      path += seg;
      if (dt > 0) peak = Math.max(peak, seg / dt);
      if (dt >= HESITATION_MS) { hesitations += 1; hesitationMs += dt; }
      area += (q.x * p.y - p.x * q.y);
    }
  }
  area += (b.x * a.y - a.x * b.y); // close the polygon along the straight line
  const competitorMs = competitorRects.length === 0 ? null : pts.reduce((sum, p, i) => {
    if (i === 0) return sum;
    return competitorRects.some((r) => inside(p, r)) ? sum + (p.t - pts[i - 1].t) : sum;
  }, 0);
  const madRatio = Math.abs(mad) / straight;
  const xFlips = countFlips(pts.map((p) => p.x));
  const yFlips = countFlips(pts.map((p) => p.y));

  let trajectoryClass = 'curved';
  if ((competitorMs ?? 0) >= COMPETITOR_MIN_MS || xFlips >= CHANGE_MIND_FLIPS || madRatio >= CURVED_MAD_RATIO * 2) {
    trajectoryClass = 'changed_mind';
  } else if (madRatio < DIRECT_MAD_RATIO && xFlips <= 1 && hesitations === 0) {
    trajectoryClass = 'direct';
  } else if (madRatio < CURVED_MAD_RATIO) {
    trajectoryClass = 'slightly_curved';
  }

  const step = Math.max(1, Math.ceil(pts.length / MAX_LOGGED_POINTS));
  return {
    ...base,
    scorable: true,
    movement_ms: Math.round(b.t - a.t),
    click_latency_ms: Math.round(clickT - b.t),
    straight_px: Math.round(straight),
    path_px: Math.round(path),
    straightness: Math.round((path / straight) * 1000) / 1000,
    mad_px: Math.round(mad),
    mad_ratio: Math.round(madRatio * 1000) / 1000,
    auc_ratio: Math.round((Math.abs(area) / 2 / (straight * straight)) * 1000) / 1000,
    x_flips: xFlips,
    y_flips: yFlips,
    hesitations,
    hesitation_ms: Math.round(hesitationMs),
    peak_speed_px_ms: Math.round(peak * 100) / 100,
    competitor_ms: competitorMs === null ? null : Math.round(competitorMs),
    trajectory_class: trajectoryClass,
    path: pts.filter((_, i) => i % step === 0 || i === pts.length - 1)
      .map((p) => [Math.round(p.x), Math.round(p.y), Math.round(p.t - a.t)]),
  };
};

const MouseTracker = () => {
  const location = useLocation();
  const { logEvent } = useLogger();
  const logRef = useRef(logEvent);
  logRef.current = logEvent;
  const pageRef = useRef(location.pathname);

  useEffect(() => {
    const page = () => pageRef.current;
    const log = (type, elementId, data) => logRef.current('MOUSE', type, null, elementId, { page: page(), ...data });

    const samples = [];
    let lastSampleT = 0;
    let lastMoveT = performance.now();
    let pointerType = 'mouse';
    let hover = null; // { info, t0, page }
    let win = { t0: performance.now(), distance: 0, moves: 0, clicks: 0, idleMs: 0, scrolls: 0 };
    let last = null;

    const closeHover = (t) => {
      if (!hover) return;
      const dwell = t - hover.t0;
      if (dwell >= HOVER_MIN_MS) {
        const { node, ...info } = hover.info; // eslint-disable-line no-unused-vars
        log('mouse_hover', info.aoi_id, { ...info, dwell_ms: Math.round(dwell), considered: dwell >= HOVER_CONSIDER_MS, hover_page: hover.page });
      }
      hover = null;
    };

    const onMove = (e) => {
      const t = performance.now();
      pointerType = e.pointerType || 'mouse';
      const gap = t - lastMoveT;
      if (gap >= IDLE_MS) {
        log('mouse_idle', null, { idle_ms: Math.round(gap), disengaged: gap >= DISENGAGED_MS, page_hidden_during: document.hidden });
        win.idleMs += gap;
      }
      lastMoveT = t;
      if (t - lastSampleT < SAMPLE_MS) return;
      lastSampleT = t;
      const p = { x: e.pageX, y: e.pageY, t };
      if (last) win.distance += Math.hypot(p.x - last.x, p.y - last.y);
      last = p;
      win.moves += 1;
      samples.push(p);
      while (samples.length && t - samples[0].t > BUFFER_MS) samples.shift();

      const info = aoiInfo(e.target);
      if ((info?.aoi_id ?? null) !== (hover?.info.aoi_id ?? null)) {
        closeHover(t);
        if (info) hover = { info, t0: t, page: page() };
      }
    };

    const onClick = (e) => {
      win.clicks += 1;
      const target = e.target.closest?.(CLICKABLE);
      if (!target) return;
      const t = performance.now();
      const info = aoiInfo(target);
      let competitors = [];
      const role = target.closest('[data-option-role]')?.dataset.optionRole;
      if (role) {
        const other = role === 'manipulative' ? 'resistant' : 'manipulative';
        competitors = [...document.querySelectorAll(`[data-option-role="${other}"]`)].map(pageRect);
      }
      const { node, ...meta } = info ?? {}; // eslint-disable-line no-unused-vars
      // Everything is measured now, but the event is written on the next tick.
      // Logging updates React state; done inside this capture listener, React
      // re-rendered before the click reached its target and reset controlled
      // checkboxes, so a real mouse click could not tick them (found in the
      // simulated session, 18 Nov 2026: the membership-terms box never ticked).
      const pageAtClick = page();
      const decision = {
        ...meta,
        clicked_option_role: role ?? null,
        pointer_type: pointerType,
        hover_on_target_ms: hover && info && hover.info.aoi_id === info.aoi_id ? Math.round(t - hover.t0) : null,
        viewport_w: window.innerWidth,
        viewport_h: window.innerHeight,
        ...analyseReach(samples, t, competitors),
      };
      const decisionId = info?.aoi_id ?? (target.id || target.textContent?.trim().slice(0, 40) || null);
      setTimeout(() => logRef.current('MOUSE', 'mouse_decision', null, decisionId, { page: pageAtClick, ...decision }), 0);
    };

    const onScroll = () => { win.scrolls += 1; };

    const flushWindow = () => {
      const t = performance.now();
      const stillFor = t - lastMoveT;
      log('mouse_window', null, {
        window_ms: Math.round(t - win.t0),
        distance_px: Math.round(win.distance),
        samples: win.moves,
        clicks: win.clicks,
        scroll_events: win.scrolls,
        idle_ms: Math.round(Math.min(WINDOW_MS, win.idleMs + (stillFor >= IDLE_MS ? Math.min(stillFor, WINDOW_MS) : 0))),
        pointer_type: pointerType,
        page_hidden: document.hidden,
      });
      win = { t0: t, distance: 0, moves: 0, clicks: 0, idleMs: 0, scrolls: 0 };
    };

    const onLeave = () => closeHover(performance.now());
    // A full page load would lose the open hover and the partial window.
    const onPageHide = () => { closeHover(performance.now()); flushWindow(); };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('click', onClick, true); // capture: runs before the page navigates
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('pagehide', onPageHide);
    const timer = setInterval(flushWindow, WINDOW_MS);
    return () => {
      closeHover(performance.now());
      clearInterval(timer);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  useEffect(() => { pageRef.current = location.pathname; }, [location.pathname]);

  return null;
};

export default MouseTracker;
