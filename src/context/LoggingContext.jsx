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
  };

  return <LoggingContext.Provider value={value}>{children}</LoggingContext.Provider>;
};
