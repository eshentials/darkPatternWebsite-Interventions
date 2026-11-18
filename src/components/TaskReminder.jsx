import { useEffect, useRef, useState } from 'react';
import { useLogger } from '../context/LoggingContext';

/**
 * A small "Task N" chip in the navbar. Clicking it opens a speech-bubble with
 * the current task's instructions, so participants can check what they were
 * asked to do without leaving the page.
 *
 * Deliberately low-key so it does not compete with the shop or the
 * interventions: grey, closed by default, never opens on its own, and closes
 * on a click outside, on Esc, or when the task changes. Shown only while a
 * task is running.
 *
 * Every open is logged (task_reminder_opened / _closed with open_ms), so
 * reliance on the reminder can be compared between arms. data-aoi-id lets
 * the eye-tracking analysis treat the bubble as its own area.
 *
 * Keep this file identical across the three site repos.
 */
const TaskReminder = ({ taskKey, task }) => {
  const { logEvent } = useLogger();
  const [open, setOpen] = useState(false);
  const openedAt = useRef(0);
  const wrapper = useRef(null);

  const close = (how) => {
    if (!open) return;
    logEvent('TASK', 'task_reminder_closed', null, `task-reminder-${taskKey}`, {
      how, open_ms: Math.round(performance.now() - openedAt.current),
    });
    setOpen(false);
  };

  // Close when the running task changes.
  useEffect(() => () => setOpen(false), [taskKey]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapper.current?.contains(e.target)) close('outside_click'); };
    const onKey = (e) => { if (e.key === 'Escape') close('escape'); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!taskKey || !task) return null;
  const number = taskKey.replace(/\D/g, '');
  const heading = task.title.replace(/^Task \d+:\s*/, '');

  const toggle = () => {
    if (open) { close('chip'); return; }
    openedAt.current = performance.now();
    logEvent('TASK', 'task_reminder_opened', null, `task-reminder-${taskKey}`, { task_number: Number(number) });
    setOpen(true);
  };

  return (
    <div ref={wrapper} className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={`Show the instructions for task ${number}`}
        className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
          open ? 'border-gray-400 bg-gray-100 text-gray-800' : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
        }`}
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 7v4M8 4.6v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        Task {number}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={task.title}
          data-aoi-id={`task-reminder-${taskKey}`}
          className="absolute right-0 top-full z-[60] mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white p-3 text-left shadow-lg"
        >
          <span aria-hidden="true" className="absolute -top-1.5 right-6 h-3 w-3 rotate-45 border-l border-t border-gray-200 bg-white" />
          <div className="mb-1.5 flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-gray-800">
              Task {number} · {heading}
            </p>
            <button type="button" onClick={() => close('x')} aria-label="Close"
              className="-mr-1 -mt-1 rounded px-1 text-sm leading-none text-gray-400 hover:text-gray-700">×</button>
          </div>
          <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-gray-600">
            {task.instructions.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
};

export default TaskReminder;
