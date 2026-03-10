import React, { createContext, useContext, useState, useEffect } from 'react';

const LoggingContext = createContext();

export const useLogger = () => {
  const context = useContext(LoggingContext);
  if (!context) {
    throw new Error('useLogger must be used within LoggingProvider');
  }
  return context;
};

export const LoggingProvider = ({ children }) => {
  const [participantId, setParticipantId] = useState('');
  const [logs, setLogs] = useState([]);

  // Tracks which product descriptions have been opened this session (productId → true)
  const [descriptionReadMap, setDescriptionReadMap] = useState({});
  // Running total of unique product descriptions opened
  const [descriptionsCount, setDescriptionsCount] = useState(0);

  // Running total of product pages opened (increments on every visit, including revisits)
  const [productsViewedCount, setProductsViewedCount] = useState(0);
  // Timestamp of the very first product page opened this session
  const [firstProductClickTimestamp, setFirstProductClickTimestamp] = useState(null);

  useEffect(() => {
    // Generate or retrieve participant ID
    let id = localStorage.getItem('dpri_participant_id');
    if (!id) {
      id = 'p_' + Math.random().toString(36).substr(2, 9);
      localStorage.setItem('dpri_participant_id', id);
    }
    setParticipantId(id);
  }, []);

  const logEvent = (taskId, eventType, outcomeType = null, elementId = null, extraData = {}) => {
    const logEntry = {
      timestamp: new Date().toISOString(),
      participant_id: participantId,
      task_id: taskId,
      event_type: eventType,
      outcome_type: outcomeType,
      element_id: elementId,
      ...extraData
    };

    console.log('[DPRI Log]', logEntry);
    setLogs(prev => [...prev, logEntry]);
  };

  /**
   * Called when a product's description accordion is opened.
   * Sets DescriptionReaditem[productId] = true and increments descriptionsCount,
   * but only once per product per page session.
   */
  const markDescriptionRead = (productId) => {
    const key = `DescriptionReaditem${productId}`;
    if (descriptionReadMap[key]) return; // already fired — no-op

    const newMap = { ...descriptionReadMap, [key]: true };
    const newCount = descriptionsCount + 1;

    setDescriptionReadMap(newMap);
    setDescriptionsCount(newCount);

    logEvent('description_read', 'description_opened', null, `product-description-${productId}`, {
      [key]: true,
      descriptionsCount: newCount,
    });

    console.log(`[DPRI] ${key} = true | descriptionsCount = ${newCount}`);
  };

  /**
   * Called every time a product detail page mounts.
   * Increments productsViewedCount on each visit (including revisits to the same product).
   * Records firstProductClickTimestamp only once per session.
   */
  const markProductViewed = (productId) => {
    const now = new Date().toISOString();
    const isFirst = firstProductClickTimestamp === null;
    const newCount = productsViewedCount + 1;

    if (isFirst) setFirstProductClickTimestamp(now);
    setProductsViewedCount(newCount);

    logEvent('product_view', 'product_page_opened', null, `product-${productId}`, {
      product_id: productId,
      productsViewedCount: newCount,
      firstProductClickTimestamp: isFirst ? now : firstProductClickTimestamp,
    });

    console.log(
      `[DPRI] product_view: productId=${productId} | productsViewedCount=${newCount}` +
      (isFirst ? ` | firstProductClickTimestamp=${now}` : '')
    );
  };

  const exportLogs = () => {
    return JSON.stringify(logs, null, 2);
  };

  const value = {
    logEvent,
    exportLogs,
    participantId,
    markDescriptionRead,
    descriptionReadMap,
    descriptionsCount,
    markProductViewed,
    productsViewedCount,
    firstProductClickTimestamp,
  };

  return <LoggingContext.Provider value={value}>{children}</LoggingContext.Provider>;
};
