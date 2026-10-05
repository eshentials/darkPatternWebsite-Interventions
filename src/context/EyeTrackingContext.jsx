import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from './AuthContext';
import { useIntervention } from './InterventionContext';

/**
 * EyeTrackingContext — manages the Gazepoint GP3 eye tracker integration.
 *
 * Lifecycle:
 *   1. On user login (user.key exists) → auto-starts eyetracker.py via /api/eye/start
 *   2. The Python process connects to Gazepoint Control → calibrates → monitors
 *   3. This context polls /api/eye/status every 3s to get latest readings
 *   4. On user logout or unmount → stops via /api/eye/stop
 *
 * Cognitive load detection:
 *   - Each 5s window produces a cognitive_load_score (0.0–1.0) and level (Low/Moderate/High)
 *   - "Elevated" = sustained high cognitive load across multiple windows (streak ≥ 4.0)
 *   - The InterventionContext subscribes to cognitiveLoad via this context
 *     and triggers personalized interventions when cognitive load is elevated
 *
 * AOI tracking:
 *   - Task pages can call sendAoiUpdate() to register DOM element bounding rectangles
 *   - The Python script uses these to map gaze points to specific UI elements
 */
const EyeTrackingContext = createContext();

const POLL_INTERVAL_MS = 3000; // Poll every 3s (faster than watch since windows are 5s)

export const useEyeTracking = () => {
  const context = useContext(EyeTrackingContext);
  if (!context) {
    throw new Error('useEyeTracking must be used within EyeTrackingProvider');
  }
  return context;
};

export const EyeTrackingProvider = ({ children }) => {
  const { user } = useAuth();
  const { submitEyeSignal } = useIntervention();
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
  const [autoStarted, setAutoStarted] = useState(false);
  const pollRef = useRef(null);
  const prevSequenceRef = useRef(null);

  // Derived values from latest entry
  const latestEye = eyeStatus.latest_entry?.eye_data;
  const cognitiveLoadLevel = latestEye?.cognitive_load_level ?? 'Low';
  const cognitiveLoadScore = latestEye?.cognitive_load_score ?? 0;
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

  // ── Auto-start on login ──────────────────────────────────
  useEffect(() => {
    if (user?.key !== undefined && user?.key !== null && !autoStarted) {
      setAutoStarted(true);
      console.log('[EyeTrackingContext] Auto-starting eye tracker for user key:', user.key);
      startEyeTracker(user.key);
    }
  }, [user?.key, autoStarted, startEyeTracker]);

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
  useEffect(() => {
    const entry = eyeStatus.latest_entry;
    if (!entry || entry.eye_data?.is_baseline) return;

    const seq = entry.sequence_number;
    if (seq === prevSequenceRef.current) return; // already forwarded
    prevSequenceRef.current = seq;

    // Forward every window, including Low ones: the adaptive low-load prompt
    // depends on them. (Previously only non-Low windows were forwarded, so the
    // low-load trigger could never fire.)
    const ed = entry.eye_data;
    if (ed?.cognitive_load_level) {
      submitEyeSignal({
        sequence: seq,
        level: ed.cognitive_load_level,
        score: ed.cognitive_load_score ?? 0,
        elevated: ed.cognitive_load_elevated ?? false,
        pupilChange: ed.pupil_change_pct ?? 0,
        aoiHits: ed.aoi_hits ?? {},
      });
    }
  }, [eyeStatus.latest_entry, submitEyeSignal]);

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
