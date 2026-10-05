import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useLogger } from '../context/LoggingContext';
import { collectAois, getScreenGeometry } from '../lib/study';

/**
 * Logs where every tagged dark-pattern and intervention element is on screen,
 * whenever that changes (route change, scroll, resize, DOM change). Offline
 * analysis joins these snapshots with the eye tracker's fixation log by
 * epoch_ms to decide whether each pattern / intervention was looked at.
 *
 * Also logs a dp_exposed event the first time each pattern element appears on
 * a page, which is the exposure record for the master dataset.
 *
 * Keep this file identical across the three site repos.
 */
const SNAPSHOT_THROTTLE_MS = 300;

const AoiTracker = ({ onSnapshot }) => {
  const location = useLocation();
  const { logEvent } = useLogger();
  const lastSignature = useRef('');
  const exposedOnPage = useRef(new Set());
  const timer = useRef(null);
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;

  useEffect(() => {
    exposedOnPage.current = new Set();
    lastSignature.current = '';

    const takeSnapshot = () => {
      timer.current = null;
      const aois = collectAois();
      const signature = JSON.stringify(aois);
      if (signature === lastSignature.current) return;
      lastSignature.current = signature;

      logEvent('AOI', 'aoi_snapshot', null, null, {
        page: location.pathname,
        aois,
        geometry: getScreenGeometry(),
      });

      aois
        .filter((aoi) => aoi.kind === 'pattern' && !exposedOnPage.current.has(aoi.id))
        .forEach((aoi) => {
          exposedOnPage.current.add(aoi.id);
          logEvent('AOI', 'dp_exposed', null, aoi.id, {
            page: location.pathname,
            pattern_type: aoi.pattern_type,
          });
        });

      onSnapshotRef.current?.(aois);
    };

    const schedule = () => {
      if (timer.current) return;
      timer.current = setTimeout(takeSnapshot, SNAPSHOT_THROTTLE_MS);
    };

    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [location.pathname, logEvent]);

  return null;
};

export default AoiTracker;
