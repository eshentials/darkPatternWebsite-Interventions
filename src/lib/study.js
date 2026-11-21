/**
 * Study-session context shared by all three study sites.
 *
 * Keep this file identical across the three site repos — only SITE differs.
 * See study/README.md in the darkPatternWebsite-Interventions repo.
 *
 * The session runner opens each site with ?pid=<Participant_ID>&phase=<n>.
 * Those values are stored per-origin and attached to every logged event, so one
 * Participant_ID carries across all three sites and every event knows its phase.
 */

export const SITE = { id: 'techbuy', build: 'C1', defaultPhase: 2 };

const STORAGE_KEY = 'study_context';

let cachedContext = null;
let studyArm = null;

const safeRead = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const safeWrite = (value) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage unavailable — context stays in memory for this page load.
  }
};

/**
 * Reads ?pid / ?phase (and ?arm, honoured only when there is no pid) from the
 * URL once, persists them, and removes them from the address bar so the
 * participant never sees them.
 */
export const getStudyContext = () => {
  if (cachedContext) return cachedContext;

  const params = new URLSearchParams(window.location.search);
  const urlPid = params.get('pid');
  const urlPhase = params.get('phase');
  const urlArm = params.get('arm');

  let context = safeRead();

  if (urlPid) {
    // A new participant starts from a clean slate on this site: carts, pre-set
    // add-on state, task progress and logins from the previous session are
    // otherwise kept in this browser's storage and leak into the next one.
    if (context?.participantId !== urlPid.trim()) {
      try { localStorage.clear(); } catch { /* storage unavailable */ }
    }
    context = {
      participantId: urlPid.trim(),
      phase: Number.parseInt(urlPhase ?? '', 10) || SITE.defaultPhase,
      startedAtEpochMs: Date.now(),
      devArm: null,
    };
    safeWrite(context);
  } else if (urlArm) {
    // Dev / pilot only: an arm can be forced when no participant is set.
    context = {
      ...(context ?? {}),
      participantId: null,
      phase: SITE.defaultPhase,
      devArm: urlArm,
    };
    safeWrite(context);
  }

  if (urlPid || urlPhase || urlArm) {
    params.delete('pid');
    params.delete('phase');
    params.delete('arm');
    const query = params.toString();
    const cleanUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(null, '', cleanUrl);
  }

  cachedContext = context ?? {
    participantId: null,
    phase: SITE.defaultPhase,
    startedAtEpochMs: null,
    devArm: null,
  };
  return cachedContext;
};

export const isStudyMode = () => Boolean(getStudyContext().participantId);

export const setStudyArm = (arm) => {
  studyArm = arm;
};

export const getStudyArm = () => studyArm;

/** Fields merged into every logged event. */
export const getStudyFields = () => {
  const context = getStudyContext();
  return {
    study_participant_id: context.participantId,
    study_phase: context.phase,
    study_site: SITE.id,
    study_build: SITE.build,
    study_arm: studyArm,
    epoch_ms: Date.now(),
    perf_ms: Math.round(performance.now() * 1000) / 1000,
    time_origin_ms: Math.round(performance.timeOrigin),
  };
};

/**
 * Converts a viewport rectangle into fractions of the physical screen, which is
 * the coordinate space Gazepoint reports (FPOGX/FPOGY). Assumes browser chrome
 * sits above the viewport; run the browser full-screen (kiosk) to make the
 * offsets zero.
 */
const toScreenFractions = (rect) => {
  const chromeLeft = window.screenX + Math.max(0, window.outerWidth - window.innerWidth);
  const chromeTop = window.screenY + Math.max(0, window.outerHeight - window.innerHeight);
  const screenW = window.screen.width || window.innerWidth;
  const screenH = window.screen.height || window.innerHeight;
  return {
    x: (chromeLeft + rect.left) / screenW,
    y: (chromeTop + rect.top) / screenH,
    width: rect.width / screenW,
    height: rect.height / screenH,
  };
};

const round4 = (n) => Math.round(n * 10000) / 10000;

/**
 * Collects every element tagged with data-aoi-id that is at least partly in the
 * viewport. Dark-pattern elements carry data-pattern-type; intervention elements
 * carry data-intervention-type (and data-pattern-type for the pattern they address).
 * The two buttons of a binary dark-pattern decision carry data-option-role
 * ("manipulative" = the prepotent option the design pushes, "resistant" = the
 * alternative), so gaze can show which one captured attention first
 * (prepotent-response inhibition; Stuyven et al., 2000).
 */
export const collectAois = () => {
  const nodes = document.querySelectorAll('[data-aoi-id]');
  const aois = [];
  nodes.forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const visible =
      rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
    if (!visible) return;
    const screenRect = toScreenFractions(rect);
    aois.push({
      id: node.dataset.aoiId,
      kind: node.dataset.interventionType ? 'intervention'
        : node.dataset.patternType ? 'pattern'
          : node.dataset.optionRole ? 'option' : 'other',
      option_role: node.dataset.optionRole ?? null,
      pattern_type: node.dataset.patternType ?? null,
      intervention_type: node.dataset.interventionType ?? null,
      x: round4(screenRect.x),
      y: round4(screenRect.y),
      width: round4(screenRect.width),
      height: round4(screenRect.height),
    });
  });
  return aois;
};

export const getScreenGeometry = () => ({
  screen_w: window.screen.width,
  screen_h: window.screen.height,
  window_x: window.screenX,
  window_y: window.screenY,
  outer_w: window.outerWidth,
  outer_h: window.outerHeight,
  inner_w: window.innerWidth,
  inner_h: window.innerHeight,
  dpr: window.devicePixelRatio,
  fullscreen: Boolean(document.fullscreenElement) ||
    (window.innerWidth === window.screen.width && window.innerHeight === window.screen.height),
});

/**
 * Small per-participant flags read when a task ends (e.g. whether the price
 * breakdown was ever opened). Cleared with the rest of storage for a new pid.
 */
const FLAGS_KEY = 'study_flags';

export const setStudyFlag = (name, value = true) => {
  try {
    const flags = JSON.parse(localStorage.getItem(FLAGS_KEY) ?? '{}');
    flags[name] = value;
    localStorage.setItem(FLAGS_KEY, JSON.stringify(flags));
  } catch {
    // Storage unavailable — the event log still has the underlying events.
  }
  try { window.dispatchEvent(new Event('study-flags-changed')); } catch { /* no window */ }
};

export const getStudyFlag = (name) => {
  try {
    return JSON.parse(localStorage.getItem(FLAGS_KEY) ?? '{}')[name] ?? false;
  } catch {
    return false;
  }
};
