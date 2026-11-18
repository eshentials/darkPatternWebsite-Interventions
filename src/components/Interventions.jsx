import React, { useEffect, useId, useRef, useState } from 'react';
import { useIntervention } from '../context/InterventionContext';
import { ASSISTANT_NAME, PATTERN_INFO, TIME_THRESHOLDS, patternInfoLines } from '../data/interventionConfig';

/*
 * All assistant UI shares one look in every arm: a white card with an indigo
 * "Shopping Check" header — visibly separate from the shop's blue, at the same
 * brightness everywhere (pupil size reacts to brightness).
 *
 * Every message line carries data-aoi-id / data-intervention-type /
 * data-pattern-type so AoiTracker can log where it is for the gaze analysis.
 */

const INDIGO = '#3730A3';

const ShieldIcon = ({ color = INDIGO }) => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

const CheckIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#047857" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12l5 5 9-10" />
  </svg>
);

/** Numbered circle that ties a product-page element to its message line. */
const MarkerDot = ({ number }) => (
  <span
    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
    style={{ background: INDIGO }}
  >
    {number}
  </span>
);

/** Logs pointer dwell on a message (engagement measure, every arm). */
const useHoverLog = (taskId, layer, patterns) => {
  const { logMessageHover } = useIntervention();
  const enteredAt = useRef(null);
  return {
    onMouseEnter: () => { enteredAt.current = performance.now(); },
    onMouseLeave: () => {
      if (enteredAt.current == null) return;
      logMessageHover(taskId, layer, patterns, performance.now() - enteredAt.current);
      enteredAt.current = null;
    },
  };
};

const MessageLines = ({ lines, layer, taskId, placement, numbered }) => (
  <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
    {lines.map((line) => (
      <li
        key={line.pattern}
        className="flex gap-2.5"
        data-aoi-id={`intervention-${layer}-${taskId}-${line.pattern}${placement ? `-${placement}` : ''}`}
        data-intervention-type={layer}
        data-pattern-type={line.pattern}
      >
        {numbered && line.marker ? <MarkerDot number={line.marker} /> : null}
        <div className="flex flex-col gap-0.5 text-xs leading-snug text-slate-700">
          <span><strong className="text-[13px] text-slate-900">{line.name}.</strong> {line.how}</span>
          <span className="font-semibold" style={{ color: INDIGO }}>{line.rule}</span>
        </div>
      </li>
    ))}
  </ol>
);

/** The assistant card used by every message. */
export const AssistantCard = ({
  taskId, layer, lines, framing, placement, numbered = false, onDismiss, title, className = '',
}) => {
  const hover = useHoverLog(taskId, layer, lines.map((l) => l.pattern));
  return (
    <aside
      aria-label={ASSISTANT_NAME}
      className={`overflow-hidden rounded-xl border bg-white shadow-sm ${className}`}
      style={{ borderColor: '#C7D2FE' }}
      data-aoi-id={`intervention-${layer}-${taskId}${placement ? `-${placement}` : ''}`}
      data-intervention-type={layer}
      data-pattern-type={lines.map((l) => l.pattern).join(' ')}
      {...hover}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2" style={{ background: '#EEF2FF', borderColor: '#C7D2FE' }}>
        <ShieldIcon />
        <span className="text-xs font-bold" style={{ color: INDIGO }}>
          {ASSISTANT_NAME}{title ? ` · ${title}` : ''}
        </span>
        {onDismiss && (
          <button
            type="button"
            onClick={() => onDismiss('dismissed')}
            className="ml-auto text-lg leading-none text-slate-500 hover:text-slate-800"
            aria-label="Dismiss"
          >
            ×
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2.5 px-3 py-2.5">
        {framing && <p className="m-0 text-[13px] font-semibold text-slate-900">{framing}</p>}
        <MessageLines lines={lines} layer={layer} taskId={taskId} placement={placement} numbered={numbered} />
      </div>
    </aside>
  );
};

/**
 * Declares the tactics on a page (every arm) and, in the STATIC arm, shows
 * the messages of tactics not yet shown in this task, at page load. Adaptive
 * and none arms render nothing here.
 */
export const TacticPanel = ({ taskId, patterns, placement, numbered = false, className = '' }) => {
  const { arm, registerPagePatterns, unregisterPagePatterns, deliverStatic, shownOnThisPage } = useIntervention();
  const id = useId();
  const key = [...patterns].sort().join(',');

  useEffect(() => {
    registerPagePatterns(id, patterns);
    return () => unregisterPagePatterns(id);
  }, [id, key, registerPagePatterns, unregisterPagePatterns]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (arm === 'static' && patterns.length > 0) deliverStatic(taskId, patterns, placement);
  }, [arm, key, taskId, placement, deliverStatic]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once per task: only tactics first delivered on this page are listed here;
  // tactics already shown on an earlier page keep just their markers.
  const shownHere = patterns.filter((p) => shownOnThisPage(p));
  if (arm !== 'static' || shownHere.length === 0) return null;
  return (
    <AssistantCard
      taskId={taskId}
      layer="static"
      lines={patternInfoLines(shownHere)}
      placement={placement}
      numbered={numbered}
      className={className}
    />
  );
};

/**
 * Numbered marker beside a dark-pattern element on product pages. Appears in
 * the aided arms once that tactic's message has been delivered on this page.
 */
export const PatternMarker = ({ pattern, placement }) => {
  const { aided, isDelivered } = useIntervention();
  const number = PATTERN_INFO[pattern]?.marker;
  if (!aided || !number || !isDelivered(pattern)) return null;
  return (
    <span
      data-aoi-id={`intervention-marker-${pattern}${placement ? `-${placement}` : ''}`}
      data-intervention-type="marker"
      data-pattern-type={pattern}
    >
      <MarkerDot number={number} />
    </span>
  );
};

/** Short positive feedback after a resisting action (adaptive arm). */
const FeedbackCard = ({ feedback, onDismiss }) => {
  const hover = useHoverLog(feedback.taskId, 'feedback', [feedback.pattern]);
  return (
    <aside
      aria-label={ASSISTANT_NAME}
      className="overflow-hidden rounded-xl border bg-white shadow-lg"
      style={{ borderColor: '#A7F3D0' }}
      data-aoi-id="intervention-feedback"
      data-intervention-type="feedback"
      data-pattern-type={feedback.pattern}
      {...hover}
    >
      <div className="flex items-center gap-2 border-b px-3 py-2" style={{ background: '#ECFDF5', borderColor: '#A7F3D0' }}>
        <CheckIcon />
        <span className="text-xs font-bold text-emerald-700">{ASSISTANT_NAME}</span>
        <button
          type="button"
          onClick={() => onDismiss('dismissed')}
          className="ml-auto text-lg leading-none text-slate-500 hover:text-slate-800"
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
      <p className="m-0 px-3 py-2.5 text-xs leading-snug text-slate-700">
        <strong className="text-slate-900">{feedback.framing}</strong> Rule: {feedback.rule}
      </p>
    </aside>
  );
};

/** Self-check at a decision click (both aided arms). Continue is never locked. */
const SelfCheck = ({ gate, adaptivePrompt, onClose }) => {
  const [ticks, setTicks] = useState({});
  const toggle = (id) => setTicks((prev) => ({ ...prev, [id]: !prev[id] }));
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-white/80 px-4" data-intervention-slot="selfcheck">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${ASSISTANT_NAME} ${gate.check.title}`}
        className="w-full max-w-md overflow-hidden rounded-xl border bg-white shadow-lg"
        style={{ borderColor: '#C7D2FE' }}
        data-aoi-id={`intervention-selfcheck-${gate.taskId}`}
        data-intervention-type="selfcheck"
        data-pattern-type={gate.check.items.map((i) => i.pattern).join(' ')}
      >
        <div className="flex items-center gap-2 border-b px-4 py-2.5" style={{ background: '#EEF2FF', borderColor: '#C7D2FE' }}>
          <ShieldIcon />
          <span className="text-xs font-bold" style={{ color: INDIGO }}>{ASSISTANT_NAME} · {gate.check.title}</span>
        </div>
        <div className="flex flex-col gap-3 px-4 py-4">
          {adaptivePrompt && (
            <div className="rounded-lg border px-3 py-2.5" style={{ borderColor: '#E0E7FF' }}>
              <p className="m-0 mb-2 text-[13px] font-semibold text-slate-900">{adaptivePrompt.framing}</p>
              <MessageLines lines={adaptivePrompt.lines} layer="adaptive" taskId={gate.taskId} placement="selfcheck" />
            </div>
          )}
          {gate.check.items.map((item) => (
            <label key={item.id} className="flex items-start gap-2.5 text-[13px] text-slate-900">
              <input
                type="checkbox"
                checked={Boolean(ticks[item.id])}
                onChange={() => toggle(item.id)}
                className="mt-0.5 h-[18px] w-[18px] shrink-0"
                style={{ accentColor: INDIGO }}
              />
              <span>{item.label}</span>
            </label>
          ))}
          <div className="mt-1 flex gap-2.5">
            <button
              type="button"
              onClick={() => onClose('continue', ticks)}
              className="flex-1 rounded-lg bg-primary py-3 text-sm font-semibold text-white hover:bg-primaryHover"
            >
              Continue
            </button>
            <button
              type="button"
              onClick={() => onClose('go_back', ticks)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm text-slate-600 hover:bg-slate-50"
            >
              Go back
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Renders the adaptive prompts, feedback and the self-check. Mounted once in
 * App. Prompts sit in a fixed tray at the bottom so they never move page
 * content or the button under the cursor; a prompt whose step has the
 * self-check open is shown inside the self-check instead.
 */
export const AdaptivePromptTray = () => {
  const { activeInterventions, dismissIntervention, closeSelfCheck } = useIntervention();
  const entries = Object.entries(activeInterventions);
  const gate = entries.find(([, v]) => v.layer === 'selfcheck')?.[1];
  const prompts = entries.filter(([, v]) => v.layer === 'adaptive' && !(gate && gate.taskId === v.taskId));
  const feedback = activeInterventions.feedback;

  return (
    <>
      {(prompts.length > 0 || feedback) && (
        <div className="fixed bottom-4 left-1/2 z-[55] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 space-y-2">
          {prompts.map(([key, value]) => (
            <div key={key} className="rounded-xl bg-white shadow-lg">
              <AssistantCard
                taskId={value.taskId}
                layer="adaptive"
                lines={value.lines}
                framing={value.framing}
                numbered={value.taskId === 'T1'}
                onDismiss={(result) => dismissIntervention(key, result)}
              />
            </div>
          ))}
          {feedback && <FeedbackCard feedback={feedback} onDismiss={(r) => dismissIntervention('feedback', r)} />}
        </div>
      )}
      {gate && (
        <SelfCheck
          key={gate.shownAt}
          gate={gate}
          adaptivePrompt={activeInterventions[`${gate.taskId}-adaptive`]}
          onClose={(result, ticks) => closeSelfCheck(gate.taskId, result, ticks)}
        />
      )}
    </>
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

/**
 * Cancellation decision pages: static message at load; adaptive message on a
 * hover over "Pause", or after a fixed time on the page if no hover happened
 * (equal-dose fallback).
 */
export const ObstructionInterventions = ({ placement }) => {
  const { arm, deliverFallback } = useIntervention();
  useEffect(() => {
    if (arm !== 'adaptive') return undefined;
    const t = setTimeout(() => deliverFallback('T4', 'time_on_page'), TIME_THRESHOLDS.T4.fallbackAfterMs);
    return () => clearTimeout(t);
  }, [arm, deliverFallback]);
  return <TacticPanel taskId="T4" patterns={['obstruction']} placement={placement} className="mb-4" />;
};
