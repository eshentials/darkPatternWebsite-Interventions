import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from './AuthContext';
import { useIntervention } from './InterventionContext';

/**
 * WatchContext — manages the BLE heart-rate watch integration.
 *
 * Lifecycle:
 *   1. On user login (user.key exists) → auto-starts the watch process via /api/watch/start
 *   2. The Python watch.py process runs: scans → connects → calibrates (60s) → monitors (30s windows)
 *   3. This context polls /api/watch/status every 5s during monitoring to get latest readings
 *   4. On user logout or unmount → stops the watch via /api/watch/stop
 *
 * Stress detection mechanism:
 *   - Each 30s window produces a stress_score (0.0–1.0) and stress_level ("Not Stressed"/"Mild"/"High")
 *   - "Stress elevated" = sustained high stress across multiple windows (streak ≥ 4.0)
 *   - The InterventionContext can subscribe to stressLevel/stressScore via this context
 *     and trigger personalized interventions when stress is detected
 */
const WatchContext = createContext();

const POLL_INTERVAL_MS = 5000;

export const useWatch = () => {
  const context = useContext(WatchContext);
  if (!context) {
    throw new Error('useWatch must be used within WatchProvider');
  }
  return context;
};

export const WatchProvider = ({ children }) => {
  const { user } = useAuth();
  const { submitWatchStress } = useIntervention();
  const [watchStatus, setWatchStatus] = useState({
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
  const latestWatch = watchStatus.latest_entry?.watch_data;
  const stressLevel = latestWatch?.stress_level ?? 'Not Stressed';
  const stressScore = latestWatch?.stress_score ?? 0;
  const stressElevated = latestWatch?.stress_elevated ?? false;

  // ── API calls ────────────────────────────────────────────

  const startWatch = useCallback(async (userKey) => {
    try {
      const res = await fetch('/api/watch/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: userKey }),
      });
      const data = await res.json();
      console.log('[WatchContext] Start response:', data);
      return data.success;
    } catch (err) {
      console.error('[WatchContext] Failed to start watch:', err);
      return false;
    }
  }, []);

  const stopWatch = useCallback(async () => {
    try {
      const res = await fetch('/api/watch/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      console.log('[WatchContext] Stop response:', data);
      return data.success;
    } catch (err) {
      console.error('[WatchContext] Failed to stop watch:', err);
      return false;
    }
  }, []);

  const resetBaseline = useCallback(async () => {
    try {
      const res = await fetch('/api/watch/reset-baseline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      console.log('[WatchContext] Reset baseline response:', data);
      return data.success;
    } catch (err) {
      console.error('[WatchContext] Failed to reset baseline:', err);
      return false;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/watch/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        setWatchStatus(data);
      }
    } catch (err) {
      // Silently fail — watch may not be running
    }
  }, []);

  // ── Auto-start on login ──────────────────────────────────
  useEffect(() => {
    if (user?.key !== undefined && user?.key !== null && !autoStarted) {
      setAutoStarted(true);
      console.log('[WatchContext] Auto-starting watch for user key:', user.key);
      startWatch(user.key);
    }
  }, [user?.key, autoStarted, startWatch]);

  // ── Polling ──────────────────────────────────────────────
  useEffect(() => {
    // Always poll while we have a user — the status endpoint is lightweight
    if (user?.key === undefined || user?.key === null) return;

    // Initial fetch
    fetchStatus();

    pollRef.current = setInterval(fetchStatus, POLL_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [user?.key, fetchStatus]);

  // ── Forward stress to InterventionContext ─────────────────
  useEffect(() => {
    const entry = watchStatus.latest_entry;
    if (!entry || entry.watch_data?.is_baseline) return;

    const seq = entry.sequence_number;
    if (seq === prevSequenceRef.current) return; // already forwarded
    prevSequenceRef.current = seq;

    const wd = entry.watch_data;
    if (wd?.stress_level && wd.stress_level !== 'Not Stressed') {
      submitWatchStress({
        level: wd.stress_level,
        score: wd.stress_score ?? 0,
        elevated: wd.stress_elevated ?? false,
      });
    }
  }, [watchStatus.latest_entry, submitWatchStress]);

  // ── Cleanup on unmount ───────────────────────────────────
  useEffect(() => {
    return () => {
      // Don't auto-stop on unmount — the experiment may still be running
      // Stopping is done explicitly or on the next start
    };
  }, []);

  const value = useMemo(() => ({
    watchStatus,
    stressLevel,
    stressScore,
    stressElevated,
    startWatch,
    stopWatch,
    resetBaseline,
    fetchStatus,
  }), [watchStatus, stressLevel, stressScore, stressElevated, startWatch, stopWatch, resetBaseline, fetchStatus]);

  return <WatchContext.Provider value={value}>{children}</WatchContext.Provider>;
};
