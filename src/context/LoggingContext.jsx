import React, { createContext, useContext, useCallback, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  getOrCreateParticipantId,
  getOrCreateSessionId,
} from '../lib/experiment';
import { getStudyFields } from '../lib/study';

const LoggingContext = createContext();

export const useLogger = () => {
  const context = useContext(LoggingContext);
  if (!context) {
    throw new Error('useLogger must be used within LoggingProvider');
  }
  return context;
};

export const LoggingProvider = ({ children }) => {
  const { user } = useAuth();
  const [participantId] = useState(() => getOrCreateParticipantId());
  const [logs, setLogs] = useState([]);
  const sessionId = useMemo(
    () => user?.sessionId ?? getOrCreateSessionId(user ?? { participantId }),
    [participantId, user]
  );

  // Tracks which product descriptions have been opened this session (productId → true)
  const [descriptionReadMap, setDescriptionReadMap] = useState({});
  // Running total of unique product descriptions opened
  const [descriptionsCount, setDescriptionsCount] = useState(0);

  // Running total of product pages opened (increments on every visit, including revisits)
  const [productsViewedCount, setProductsViewedCount] = useState(0);
  // Timestamp of the very first product page opened this session
  const [firstProductClickTimestamp, setFirstProductClickTimestamp] = useState(null);

  const persistLog = useCallback(async (logEntry) => {
    try {
      await fetch('/api/log-event', {
        method: 'POST',
        keepalive: true, // still delivered if the page is unloading
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(logEntry),
      });
    } catch (error) {
      console.error('[LoggingContext] Failed to persist log entry:', error);
    }
  }, []);

  const logEvent = useCallback((taskId, eventType, outcomeType = null, elementId = null, extraData = {}) => {
    const studyFields = getStudyFields();
    const logEntry = {
      timestamp: new Date(studyFields.epoch_ms).toISOString(),
      participant_id: participantId,
      session_id: sessionId,
      user_key: user?.key ?? null,
      ...studyFields,
      intervention_condition: studyFields.study_arm,
      task_id: taskId,
      event_type: eventType,
      outcome_type: outcomeType,
      element_id: elementId,
      ...extraData
    };

    console.log('[DPRI Log]', logEntry);
    setLogs(prev => [...prev, logEntry]);
    persistLog(logEntry);
  }, [participantId, persistLog, sessionId, user?.key]);

  /**
   * Called when a product's description accordion is opened.
   * Sets DescriptionReaditem[productId] = true and increments descriptionsCount,
   * but only once per product per page session.
   */
  const markDescriptionRead = useCallback((productId) => {
    const key = `DescriptionReaditem${productId}`;
    if (descriptionReadMap[key]) return; // already fired — no-op

    const newMap = { ...descriptionReadMap, [key]: true };
    const newCount = descriptionsCount + 1;

    setDescriptionReadMap(newMap);
    setDescriptionsCount(newCount);

    logEvent('T1', 'description_opened', null, `product-description-${productId}`, {
      behavior_stream: 'description_read',
      [key]: true,
      descriptionsCount: newCount,
    });

    console.log(`[DPRI] ${key} = true | descriptionsCount = ${newCount}`);
  }, [descriptionReadMap, descriptionsCount, logEvent]);

  /**
   * Called every time a product detail page mounts.
   * Increments productsViewedCount on each visit (including revisits to the same product).
   * Records firstProductClickTimestamp only once per session.
   */
  const markProductViewed = useCallback((productId) => {
    const now = new Date().toISOString();
    const isFirst = firstProductClickTimestamp === null;
    const newCount = productsViewedCount + 1;

    if (isFirst) setFirstProductClickTimestamp(now);
    setProductsViewedCount(newCount);

    logEvent('T1', 'product_page_opened', null, `product-${productId}`, {
      behavior_stream: 'product_view',
      product_id: productId,
      productsViewedCount: newCount,
      firstProductClickTimestamp: isFirst ? now : firstProductClickTimestamp,
    });

    console.log(
      `[DPRI] product_view: productId=${productId} | productsViewedCount=${newCount}` +
      (isFirst ? ` | firstProductClickTimestamp=${now}` : '')
    );
  }, [firstProductClickTimestamp, logEvent, productsViewedCount]);

  const exportLogs = useCallback(() => {
    return JSON.stringify(logs, null, 2);
  }, [logs]);

  const value = useMemo(() => ({
    logEvent,
    exportLogs,
    participantId,
    sessionId,
    logs,
    markDescriptionRead,
    descriptionReadMap,
    descriptionsCount,
    markProductViewed,
    productsViewedCount,
    firstProductClickTimestamp,
  }), [
    descriptionReadMap,
    descriptionsCount,
    exportLogs,
    firstProductClickTimestamp,
    logEvent,
    logs,
    markDescriptionRead,
    markProductViewed,
    participantId,
    productsViewedCount,
    sessionId,
  ]);

  return <LoggingContext.Provider value={value}>{children}</LoggingContext.Provider>;
};
