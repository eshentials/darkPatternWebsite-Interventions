import React, { useEffect, useState } from 'react';
import { useIntervention } from '../context/InterventionContext';

// ── Static Intervention ───────────────────────────────────────────────────────
// Rendered immediately in its slot; always visible on the page.
export const StaticIntervention = ({ taskId, text }) => {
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
        <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>{text}</span>
      </div>
    </div>
  );
};

// ── Temporal Intervention ─────────────────────────────────────────────────────
// Modal overlay that blocks an action for 3 seconds, prompting reflection.
export const TemporalIntervention = ({ taskId, intervention, onDismiss }) => {
  const [countdown, setCountdown] = useState(3);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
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
          className={`w-full py-3 rounded-lg font-semibold transition ${
            countdown > 0
              ? 'bg-bgAlt text-textMuted cursor-wait'
              : 'bg-primary text-white hover:bg-primaryHover'
          }`}
        >
          {countdown > 0 ? `Please wait (${countdown}s)` : 'Continue'}
        </button>
        <button
          onClick={() => onDismiss('dismissed')}
          className="mt-3 w-full text-textMuted hover:text-primary text-sm"
        >
          Go back and change
        </button>
      </div>
    </div>
  );
};

// ── Personalized Intervention ─────────────────────────────────────────────────
// Task-aware banner triggered by cognitive load (eye-tracker) or behavioural
// signals (add without reading, checkout without reviewing, etc.).
// Shows the task-specific title and text from interventionConfig.js.
export const PersonalizedIntervention = ({ taskId, intervention, onDismiss }) => {
  const title = intervention?.title ?? 'A quick tip';
  const text  = intervention?.text  ?? 'Take a moment to review your options.';
  const reason = intervention?.reason ?? '';

  // Icon varies by reason
  const icon = reason === 'addWithoutRead' ? '⚠️' : '💡';

  return (
    <div
      className="my-3 rounded-xl border border-amber-200 bg-amber-50 p-4 relative shadow-sm"
      data-intervention-type="personalized"
      data-task-id={taskId}
    >
      <button
        onClick={() => onDismiss('dismissed')}
        className="absolute top-2 right-3 text-textMuted hover:text-primary text-lg leading-none"
        aria-label="Dismiss"
      >
        ×
      </button>
      <div className="flex items-start gap-3 pr-6">
        <span className="text-xl mt-0.5">{icon}</span>
        <div>
          <h4 className="font-semibold text-textMain text-sm mb-1">{title}</h4>
          <p className="text-textBody text-xs leading-relaxed">{text}</p>
        </div>
      </div>
    </div>
  );
};

// ── Highlight Intervention ────────────────────────────────────────────────────
// Inline highlight rendered near a key CTA (e.g. "Decline" on subscription page).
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
