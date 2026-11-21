import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from './AuthContext';
import { useIntervention } from './InterventionContext';

/**
 * EyeTrackingContext — manages the Gazepoint GP3 eye tracker integration.
 *
 * Lifecycle:
 *   1. The session runner starts eyetracker.py for the whole session. This shop
 *      no longer starts a tracker on login (audit B5: an auto-started tracker
 *      kept running after P001 and wrote "unknown" data into the live file).
 *      /api/eye/start still exists for development use only.
 *   2. The Python process connects to Gazepoint Control → baseline → monitors
 *   3. This context polls /api/eye/status every 3s for the tracker's state, and
 *      /api/eye/live every 0.5 s for the latest load window (one every 1 s) and
 *      the raw gaze samples of the last 2 s (used for gaze-on-pattern rules)
 *   4. On user logout or unmount → stops via /api/eye/stop
 *
 * Cognitive load detection:
 *   - Each 5 s window (a new one every 1 s) produces a cognitive_load_score (0.0–1.0)
 *     and level (Low/Moderate/High), or level "Invalid" with no score when fewer
 *     than half its samples have a valid pupil (tracking lost)
 *   - "Elevated" = sustained high cognitive load across multiple windows (streak ≥ 4.0)
 *   - The InterventionContext subscribes to cognitiveLoad via this context
 *     and triggers personalized interventions when cognitive load is elevated
 *
 * AOI tracking:
 *   - Task pages can call sendAoiUpdate() to register DOM element bounding rectangles
 *   - The Python script uses these to map gaze points to specific UI elements
 */
const EyeTrackingContext = createContext();

const POLL_INTERVAL_MS = 3000; // tracker state (running / calibrating / baseline)
const LIVE_POLL_MS = 500;      // load windows + raw gaze; was 3 s, which added up to 3 s of lag

export const useEyeTracking = () => {
  const context = useContext(EyeTrackingContext);
  if (!context) {
    throw new Error('useEyeTracking must be used within EyeTrackingProvider');
  }
  return context;
};

export const EyeTrackingProvider = ({ children }) => {
  const { user } = useAuth();
  const { submitEyeSignal, submitGazeSamples } = useIntervention();
  const [eyeStatus, setEyeStatus] = useState({
    running: false,
    connected: false,
    calibrating: false,
    monitoring: false,
    baseline_complete: false,
    baseline_metrics: null,
    latest_entry: null,
    readings_count: 0,
  });
  const pollRef = useRef(null);
  const prevSequenceRef = useRef(null);

  // Derived values from latest entry
  const latestEye = eyeStatus.latest_entry?.eye_data;
  const cognitiveLoadLevel = latestEye?.cognitive_load_level ?? 'Low';
  const cognitiveLoadScore = latestEye?.cognitive_load_score ?? null;
  const cognitiveLoadElevated = latestEye?.cognitive_load_elevated ?? false;
  const pupilDilation = latestEye?.pupil_change_pct ?? 0;
  const gazePosition = useMemo(() => ({
    x: latestEye?.gaze_x ?? 0.5,
    y: latestEye?.gaze_y ?? 0.5,
  }), [latestEye?.gaze_x, latestEye?.gaze_y]);

  // ── API calls ────────────────────────────────────────────

  const startEyeTracker = useCallback(async (userKey) => {
    try {
      const res = await fetch('/api/eye/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: userKey }),
      });
      const data = await res.json();
      console.log('[EyeTrackingContext] Start response:', data);
      return data.success;
    } catch (err) {
      console.error('[EyeTrackingContext] Failed to start eye tracker:', err);
      return false;
    }
  }, []);

  const stopEyeTracker = useCallback(async () => {
    try {
      const res = await fetch('/api/eye/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      console.log('[EyeTrackingContext] Stop response:', data);
      return data.success;
    } catch (err) {
      console.error('[EyeTrackingContext] Failed to stop eye tracker:', err);
      return false;
    }
  }, []);

  const resetBaseline = useCallback(async () => {
    try {
      const res = await fetch('/api/eye/reset-baseline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      console.log('[EyeTrackingContext] Reset baseline response:', data);
      return data.success;
    } catch (err) {
      console.error('[EyeTrackingContext] Failed to reset baseline:', err);
      return false;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/eye/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        setEyeStatus(data);
      }
    } catch (err) {
      // Silently fail — eye tracker may not be running
    }
  }, []);

  /**
   * sendAoiUpdate — called by task pages to register AOI bounding rectangles.
   *
   * @param {Object} aoiData - Map of { elementId: { x, y, width, height } }
   *   All coordinates should be normalized (0-1) relative to viewport.
   *
   * Usage in a task page component:
   *   const { sendAoiUpdate } = useEyeTracking();
   *   useEffect(() => {
   *     const btn = document.getElementById('task3-accept-subscription');
   *     if (btn) {
   *       const rect = btn.getBoundingClientRect();
   *       sendAoiUpdate({
   *         'task3-accept-subscription': {
   *           x: rect.left / window.innerWidth,
   *           y: rect.top / window.innerHeight,
   *           width: rect.width / window.innerWidth,
   *           height: rect.height / window.innerHeight,
   *         }
   *       });
   *     }
   *   }, []);
   */
  const sendAoiUpdate = useCallback(async (aoiData) => {
    try {
      const res = await fetch('/api/eye/update-aoi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aoi: aoiData }),
      });
      const data = await res.json();
      console.log('[EyeTrackingContext] AOI update response:', data);
      return data.success;
    } catch (err) {
      console.error('[EyeTrackingContext] Failed to update AOI:', err);
      return false;
    }
  }, []);

  // (Auto-start on login removed 18 Nov 2026 — only the session runner starts the tracker.)

  // ── Polling ──────────────────────────────────────────────
  useEffect(() => {
    if (user?.key === undefined || user?.key === null) return;

    // Initial fetch
    fetchStatus();

    pollRef.current = setInterval(fetchStatus, POLL_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [user?.key, fetchStatus]);

  // ── Forward cognitive load to InterventionContext ─────────
  const forwardWindow = useCallback((entry) => {
    if (!entry || entry.eye_data?.is_baseline) return;

    const seq = entry.sequence_number;
    if (seq === undefined || seq === prevSequenceRef.current) return; // already forwarded
    prevSequenceRef.current = seq;

    // Forward every window, including Low and Invalid ones. Invalid windows
    // (tracking lost) carry no score; the adaptive rules treat them as
    // "unknown", never as low load.
    const ed = entry.eye_data;
    if (ed?.cognitive_load_level) {
      submitEyeSignal({
        sequence: seq,
        epochMs: entry.epoch_ms ?? null,
        level: ed.cognitive_load_level,
        valid: ed.valid !== false && typeof ed.cognitive_load_score === 'number',
        validFraction: ed.pupil_valid_fraction ?? null,
        score: typeof ed.cognitive_load_score === 'number' ? ed.cognitive_load_score : null,
        elevated: ed.cognitive_load_elevated ?? false,
        pupilChange: ed.pupil_change_pct ?? 0,
        aoiHits: ed.aoi_hits ?? {},
      });
    }
  }, [submitEyeSignal]);

  useEffect(() => {
    forwardWindow(eyeStatus.latest_entry);
  }, [eyeStatus.latest_entry, forwardWindow]);

  // ── Live feed: load windows + raw gaze every 0.5 s ───────
  useEffect(() => {
    if (user?.key === undefined || user?.key === null) return undefined;
    let cancelled = false;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const res = await fetch('/api/eye/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
        const data = await res.json();
        if (cancelled) return;
        if (data?.fresh && data.live) {
          forwardWindow(data.live.latest_window);
          submitGazeSamples(data.live.samples ?? [], {
            gazeValidFraction: data.live.gaze_valid_fraction ?? 0,
            receivedAt: Date.now(),
          });
        } else {
          submitGazeSamples([], { gazeValidFraction: 0, receivedAt: Date.now(), stale: true });
        }
      } catch {
        // tracker not running
      } finally {
        busy = false;
      }
    };
    const id = setInterval(tick, LIVE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [user?.key, forwardWindow, submitGazeSamples]);

  const value = useMemo(() => ({
    eyeStatus,
    cognitiveLoadLevel,
    cognitiveLoadScore,
    cognitiveLoadElevated,
    pupilDilation,
    gazePosition,
    startEyeTracker,
    stopEyeTracker,
    resetBaseline,
    fetchStatus,
    sendAoiUpdate,
  }), [eyeStatus, cognitiveLoadLevel, cognitiveLoadScore, cognitiveLoadElevated,
       pupilDilation, gazePosition, startEyeTracker, stopEyeTracker, resetBaseline,
       fetchStatus, sendAoiUpdate]);

  return <EyeTrackingContext.Provider value={value}>{children}</EyeTrackingContext.Provider>;
};
