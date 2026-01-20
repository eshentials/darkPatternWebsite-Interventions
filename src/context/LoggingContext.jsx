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
      event_type: eventType, // 'task_start', 'task_end', 'outcome_selected', 'recovery_triggered', 'page_load'
      outcome_type: outcomeType, // 'manipulative', 'resistant', or null
      element_id: elementId,
      ...extraData
    };

    console.log('[DPRI Log]', logEntry);
    setLogs(prev => [...prev, logEntry]);
    
    // In a real experiment, this would send to a server
    // For now, we keep it in state/console
  };

  const exportLogs = () => {
    return JSON.stringify(logs, null, 2);
  };

  const value = {
    logEvent,
    exportLogs,
    participantId
  };

  return <LoggingContext.Provider value={value}>{children}</LoggingContext.Provider>;
};
