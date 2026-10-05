import React, { useEffect, useRef, useState } from 'react';
import { useIntervention } from '../context/InterventionContext';
import { patternInfoLines } from '../data/interventionConfig';

/*
 * All intervention UI shares one visual style (same colours, size and type) so
 * that arms differ in content timing only, and so that pupil-size changes are
 * not driven by differently bright boxes. The temporal gate uses a light
 * overlay for the same reason.
 *
 * Every line carries data-aoi-id / data-intervention-type / data-pattern-type
 * so AoiTracker can log where it is for the gaze analysis.
 */

const BOX_CLASS = 'rounded-lg border border-borderSoft bg-accentLight p-3 text-sm text-primary';

const InfoIcon = () => (
  <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
      d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const InfoLines = ({ lines, layer, taskId, placement }) => (
  <ul className="space-y-1.5">
    {lines.map(({ pattern, text }) => (
      <li
        key={pattern}
        className="flex items-start gap-2"
        data-aoi-id={`intervention-${layer}-${taskId}-${pattern}${placement ? `-${placement}` : ''}`}
        data-intervention-type={layer}
        data-pattern-type={pattern}
      >
        <InfoIcon />
        <span>{text}</span>
      </li>
    ))}
  </ul>
);

const useLogShownOnce = (taskId, layer, patterns, placement) => {
  const { logIntervention } = useIntervention();
  const logged = useRef(false);
  const key = patterns.join(',');
  useEffect(() => {
    if (logged.current || patterns.length === 0) return;
    logged.current = true;
    logIntervention(taskId, layer, 'shown', {
      trigger_reason: 'page_load',
      pattern_types: patterns,
      placement: placement ?? null,
    });
  }, [taskId, layer, key, placement, logIntervention]); // eslint-disable-line react-hooks/exhaustive-deps
};

// ── Static banner ─────────────────────────────────────────────────────────────
// Rendered for everyone in the static and adaptive arms, at a fixed point.
export const StaticIntervention = ({ taskId, patterns, placement, className = 'my-2' }) => {
  const { canShow } = useIntervention();
  const visible = canShow('static');
  const lines = patternInfoLines(patterns ?? []);
  useLogShownOnce(taskId, 'static', visible ? lines.map((l) => l.pattern) : [], placement);

  if (!visible || lines.length === 0) return null;
  return (
    <div className={`${BOX_CLASS} ${className}`} data-intervention-slot="static">
      <InfoLines lines={lines} layer="static" taskId={taskId} placement={placement} />
    </div>
  );
};

// ── Highlight ─────────────────────────────────────────────────────────────────
// Inline note placed next to a key choice (e.g. the decline button).
export const HighlightIntervention = ({ taskId, pattern, placement }) => {
  const { canShow } = useIntervention();
  const visible = canShow('highlight');
  const lines = patternInfoLines([pattern]);
  useLogShownOnce(taskId, 'highlight', visible ? lines.map((l) => l.pattern) : [], placement);

  if (!visible || lines.length === 0) return null;
  return (
    <div className={`${BOX_CLASS} mt-1`}>
      <InfoLines lines={lines} layer="highlight" taskId={taskId} placement={placement} />
    </div>
  );
};

// ── Adaptive prompt ───────────────────────────────────────────────────────────
// Same information as the static banner, prefixed with what the participant
// just did, shown at the moment it happened.
export const AdaptivePrompt = ({ taskId, intervention, onDismiss, framingOnly = false }) => {
  if (!intervention) return null;
  return (
    <div
      className={`${BOX_CLASS} relative`}
      data-aoi-id={`intervention-adaptive-${taskId}`}
      data-intervention-type="adaptive"
      data-pattern-type={intervention.lines.map((l) => l.pattern).join(' ')}
    >
      {onDismiss && (
        <button
          onClick={() => onDismiss('dismissed')}
          className="absolute top-1.5 right-2.5 text-textMuted hover:text-primary text-lg leading-none"
          aria-label="Dismiss"
        >
          ×
        </button>
      )}
      <p className={`font-semibold pr-6 ${framingOnly ? '' : 'mb-1.5'}`}>{intervention.framing}</p>
      {!framingOnly && <InfoLines lines={intervention.lines} layer="adaptive" taskId={taskId} />}
    </div>
  );
};

// Back-compat alias for older imports.
export const PersonalizedIntervention = AdaptivePrompt;

// ── Temporal review gate ──────────────────────────────────────────────────────
// Holds a decision for 3 seconds and repeats the pattern information. In the
// adaptive arm, a contingent prompt triggered by the same click is shown inside
// the gate so it is seen before the participant continues. Inside the gate only
// its "you just did X" sentence is shown: the gate already lists the same
// information, so the arms see identical information and differ in framing.
export const TemporalIntervention = ({ taskId, intervention, adaptivePrompt, onDismiss }) => {
  const [countdown, setCountdown] = useState(3);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div
      className="fixed inset-0 bg-white/80 z-[60] flex items-center justify-center px-4"
      data-intervention-slot="temporal"
    >
      <div
        className="card-premium p-6 max-w-md w-full"
        data-aoi-id={`intervention-temporal-${taskId}`}
        data-intervention-type="temporal"
        data-pattern-type={(intervention?.lines ?? []).map((l) => l.pattern).join(' ')}
      >
        <h3 className="text-lg font-semibold text-textMain mb-3">Before you continue</h3>
        {adaptivePrompt && <AdaptivePrompt taskId={taskId} intervention={adaptivePrompt} framingOnly />}
        <div className={`${BOX_CLASS} mb-5`}>
          <InfoLines lines={intervention?.lines ?? []} layer="temporal" taskId={taskId} />
        </div>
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

// ── Hover-dwell trigger ───────────────────────────────────────────────────────
// Calls onDwell once the pointer has rested on an element for `ms`.
export const useHoverDwell = (onDwell, ms) => {
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    onMouseEnter: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(onDwell, ms);
    },
    onMouseLeave: () => clearTimeout(timer.current),
  };
};

// ── Static slot for the membership-cancellation pages ─────────────────────────
export const ObstructionInterventions = ({ placement }) => (
  <StaticIntervention taskId="T4" patterns={['obstruction']} placement={placement} className="mb-4" />
);

// ── Adaptive prompt tray ──────────────────────────────────────────────────────
// All adaptive prompts appear here, fixed at the bottom of the screen, so they
// never push page content (or the button under the cursor) out of place.
// A prompt whose task currently has the review gate open is shown inside the
// gate instead.
export const AdaptivePromptTray = () => {
  const { activeInterventions, dismissIntervention } = useIntervention();
  const prompts = Object.entries(activeInterventions)
    .filter(([, value]) => value.layer === 'adaptive' && !activeInterventions[`${value.taskId}-temporal`]);
  if (prompts.length === 0) return null;
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[55] w-[min(36rem,calc(100vw-2rem))] space-y-2">
      {prompts.map(([key, value]) => (
        <div key={key} className="bg-white rounded-lg shadow-lg">
          <AdaptivePrompt
            taskId={value.taskId}
            intervention={value}
            onDismiss={(result) => dismissIntervention(key, result)}
          />
        </div>
      ))}
    </div>
  );
};
