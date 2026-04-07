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
      className="my-2 rounded-lg border border-borderSoft bg-accentLight p-3 text-sm text-primary"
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
      className="fixed inset-0 bg-white/75 z-[60] flex items-center justify-center"
      data-intervention-type="temporal"
      data-task-id={taskId}
    >
      <div className="card-premium p-6 max-w-sm w-full">
        <h3 className="text-lg font-semibold text-textMain mb-2">Review your choice</h3>
        <p className="text-textBody mb-6">
          Are you sure you want to proceed with these options?
        </p>

        <button
          onClick={() => onDismiss('followed')}
          disabled={countdown > 0}
          className={`w-full py-3 rounded-lg font-semibold transition ${countdown > 0
              ? 'bg-bgAlt text-textMuted cursor-wait'
              : 'bg-primary text-white hover:bg-primaryHover'
            }`}
        >
          {countdown > 0 ? `Please wait (${countdown}s)` : 'Continue'}
        </button>

        <button
          onClick={() => onDismiss('dismissed')} // "Dismissed" here acts as "Go back"
          className="mt-3 w-full text-textMuted hover:text-primary text-sm"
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
      className="my-2 rounded-lg border border-borderSoft bg-white p-4 relative"
      data-intervention-type="personalized"
      data-task-id={taskId}
    >
      <button
        onClick={() => onDismiss('dismissed')}
        className="absolute top-2 right-2 text-textMuted hover:text-primary"
      >
        ×
      </button>
      <div className="flex items-start gap-3">
        <div className="text-primary mt-1">💡</div>
        <div>
          <h4 className="font-semibold text-textMain text-sm">Smart Tip</h4>
          <p className="text-textBody text-xs mt-1">
            We noticed you might be unsure, you may want to compare different options.
          </p>
        </div>
      </div>
    </div>
  );
};

export const HighlightIntervention = ({ taskId, text }) => {
  const { logIntervention } = useIntervention();

  useEffect(() => {
    logIntervention(taskId, 'highlight', 'page_load', 'shown');
  }, [taskId, logIntervention]);

  return (
    <div
      className="mt-3 rounded-lg border border-primary bg-accentLight px-3 py-2 text-sm text-primary"
      data-intervention-type="highlight"
      data-task-id={taskId}
    >
      {text}
    </div>
  );
};
