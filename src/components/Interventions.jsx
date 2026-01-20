import React, { useEffect, useState } from 'react';
import { useIntervention } from '../context/InterventionContext';

// --- Static Intervention ---
// Rendered immediately in the slot.
export const StaticIntervention = ({ taskId, text, placement }) => {
  const { logIntervention } = useIntervention();

  useEffect(() => {
    logIntervention(taskId, 'static', 'page_load', 'shown');
  }, [taskId, logIntervention]);

  return (
    <div 
      className="bg-blue-50 border-l-4 border-blue-500 p-3 my-2 text-sm text-blue-700 animate-fade-in"
      data-intervention-type="static"
      data-task-id={taskId}
    >
      <div className="flex items-center gap-2">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>{text}</span>
      </div>
    </div>
  );
};

// --- Temporal Intervention ---
// Rendered when triggered by an action (blocking).
export const TemporalIntervention = ({ taskId, intervention, onDismiss }) => {
  const [countdown, setCountdown] = useState(3);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div 
      className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center"
      data-intervention-type="temporal"
      data-task-id={taskId}
    >
      <div className="bg-white rounded-xl p-6 max-w-sm w-full shadow-2xl animate-scale-in">
        <h3 className="text-lg font-bold text-gray-900 mb-2">Review your choice</h3>
        <p className="text-gray-600 mb-6">
          Are you sure you want to proceed with these options?
        </p>
        
        <button
          onClick={() => onDismiss('followed')}
          disabled={countdown > 0}
          className={`w-full py-3 rounded-lg font-semibold transition ${
            countdown > 0 
              ? 'bg-gray-200 text-gray-500 cursor-wait' 
              : 'bg-primary text-white hover:bg-secondary'
          }`}
        >
          {countdown > 0 ? `Please wait (${countdown}s)` : 'Continue'}
        </button>
        
        <button
          onClick={() => onDismiss('dismissed')} // "Dismissed" here acts as "Go back"
          className="mt-3 w-full text-gray-500 hover:text-gray-700 text-sm"
        >
          Go back and change
        </button>
      </div>
    </div>
  );
};

// --- Personalized Intervention ---
// Triggered by signals.
export const PersonalizedIntervention = ({ taskId, intervention, onDismiss }) => {
  return (
    <div 
      className="bg-purple-50 border border-purple-200 rounded-lg p-4 my-2 shadow-sm animate-slide-up relative"
      data-intervention-type="personalized"
      data-task-id={taskId}
    >
      <button 
        onClick={() => onDismiss('dismissed')}
        className="absolute top-2 right-2 text-gray-400 hover:text-gray-600"
      >
        ×
      </button>
      <div className="flex items-start gap-3">
        <div className="text-purple-500 mt-1">💡</div>
        <div>
          <h4 className="font-semibold text-purple-900 text-sm">Smart Tip</h4>
          <p className="text-purple-800 text-xs mt-1">
            We noticed you might be unsure. Did you know you can compare other options before deciding?
          </p>
        </div>
      </div>
    </div>
  );
};
