#!/usr/bin/env node
/**
 * Session runner — one in-lab session, one participant, start to finish.
 *
 *   node study/session-runner/server.mjs        → http://localhost:5180
 *
 * Responsibilities
 *   - Accepts a Participant_ID that must exist in the pre-generated
 *     randomization list. The arm is never shown or chosen here; TechBuy looks
 *     it up itself.
 *   - Owns the GP3 eye tracker (eyetracker/eyetracker.py) for the whole
 *     session (Phase 0 → 4). Every phase marker is written into its raw file
 *     and its clock offset is measured. Mouse tracking runs inside the shops
 *     (src/components/MouseTracker.jsx; rules in study/MOUSE_RULES.md).
 *   - Runs Phase 0 (rest baseline + mental arithmetic) and stores the
 *     per-participant cognitive-load reference TechBuy normalises against.
 *   - Opens each site with ?pid=…&phase=…, so every event carries both.
 *   - Runs the Phase 4 questionnaire and debrief.
 *
 * Everything is written to study/sessions/<Participant_ID>/.
 * No npm dependencies.
 */
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDY_DIR = path.resolve(HERE, '..');
const REPO_DIR = path.resolve(STUDY_DIR, '..');
const SESSIONS_DIR = path.join(STUDY_DIR, 'sessions');
const PUBLIC_DIR = path.join(HERE, 'public');
const EYE_DIR = path.join(REPO_DIR, 'eyetracker');
const EYE_SCRIPT = path.join(EYE_DIR, 'eyetracker.py');
const EYE_DATA_FILE = path.join(EYE_DIR, 'eye_data.json');
const EYE_LOCK = path.join(EYE_DIR, 'session.lock');
const EYE_BASELINE_FILE = path.join(EYE_DIR, 'eye_baseline.json');
const EYE_LIVE_FILE = path.join(EYE_DIR, 'eye_live.json');
const PARENT_DIR = path.resolve(REPO_DIR, '..');
const SITE_REPOS = {
  bag: path.join(PARENT_DIR, 'c2-darkpatterns'),
  techbuy: REPO_DIR,
  protein: path.join(PARENT_DIR, 'c3-nodarkpatterns'),
};

// Data-quality thresholds (audit B1, D9). Tracking is checked over the last
// 30 s of 1-s eye windows before the rest period may start.
export const QUALITY = {
  windowSeconds: 30,
  minWindows: 20,
  minPupilValid: 0.8,
  // Gazepoint Control's calibration summary: average error in pixels. About
  // 1° of visual angle is ~40 px on a 24-inch 1920×1080 screen at 60 cm.
  maxCalibrationErrorPx: 50,
  minCalibrationPoints: 9,
};
const PORT = Number.parseInt(process.env.RUNNER_PORT ?? '5180', 10);
const RUNNER_STARTED_AT = new Date().toISOString();
const PYTHON = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');

/** Sites. Ports are fixed in each site's vite.config.js. */
const SITES = {
  bag: { site: 'bag', name: 'PaperNook (bags)', url: 'http://localhost:5181/' },
  techbuy: { site: 'techbuy', name: 'TechBuy (laptops)', url: 'http://localhost:5182/' },
  protein: { site: 'protein', name: 'NutriNova (protein)', url: 'http://localhost:5183/' },
};
const ROLES = { 1: 'Baseline', 2: 'Aided', 3: 'Transfer' };

/**
 * Phase → site for one participant (audit D2). TechBuy, which carries the
 * messages, is always Phase 2. PaperNook and NutriNova swap between Phase 1
 * (baseline) and Phase 3 (transfer) according to shop_order in the allocation
 * list, balanced within each arm.
 */
export const phasesFor = (shopOrder = 'bag_first') => {
  const [first, last] = shopOrder === 'protein_first' ? ['protein', 'bag'] : ['bag', 'protein'];
  return [first, 'techbuy', last].map((key, i) => {
    const phase = i + 1;
    return { phase, ...SITES[key], label: `Phase ${phase} · ${ROLES[phase]} · ${SITES[key].name}` };
  });
};
export const PHASES = phasesFor('bag_first');

// Phase 0 timing (seconds). The eye tracker's own baseline is the first part of
// the rest period; the remainder gives the "rest" reference windows.
// Counting backwards in steps of 17 is the high-load condition of Krejtz et al.
// (2018), which separated pupil response from a neutral baseline reliably.
// The arithmetic is done SILENTLY with the eyes on a fixation cross (typing made
// participants look at the keyboard, so the GP3 lost the eyes); the participant
// says only the last number reached, which the experimenter types in.
export const PHASE0 = {
  restSeconds: 60,
  eyeBaselineSeconds: 30,
  arithmeticInstructionSeconds: 10,
  arithmeticSeconds: 60,
  arithmeticStep: 17,
  arithmeticMethod: 'silent_fixation_report_last',
  // A rest on the same screen before each shop: a fresh pupil baseline per
  // phase, against drift and fatigue over the ~1 h session (audit D8).
  preShopRestSeconds: 30,
};

const safeId = (value) => String(value ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '');

// ── Randomization list ───────────────────────────────────────────────────────
const readAllocations = () => {
  const allocations = new Map();
  for (const file of ['randomization.csv', 'randomization_pilot.csv']) {
    const listPath = path.join(STUDY_DIR, file);
    if (!fs.existsSync(listPath)) continue;
    const [header, ...lines] = fs.readFileSync(listPath, 'utf8').trim().split(/\r?\n/);
    const cols = header.split(',');
    lines.forEach((line) => {
      const cells = line.split(',');
      const row = Object.fromEntries(cols.map((c, i) => [c, cells[i]]));
      allocations.set(row.participant_id, { ...row, list: file });
    });
  }
  return allocations;
};

// ── Session log ──────────────────────────────────────────────────────────────
const sessionDir = (pid) => path.join(SESSIONS_DIR, safeId(pid));

const appendSessionLog = async (pid, entry) => {
  if (!safeId(pid)) return;
  await fsp.mkdir(sessionDir(pid), { recursive: true });
  const line = JSON.stringify({ server_epoch_ms: Date.now(), participant_id: pid, phase: current.phase, ...entry });
  await fsp.appendFile(path.join(sessionDir(pid), 'session_log.jsonl'), `${line}\n`);
};

const current = { participantId: null, phase: 0 };

/** Adds a flag (e.g. eye tracker skipped) to session.json; flagged sessions are reviewed before analysis. */
const addSessionFlag = async (pid, flag, data = {}) => {
  const file = path.join(sessionDir(pid), 'session.json');
  const session = JSON.parse(await fsp.readFile(file, 'utf8'));
  session.flags = [...(session.flags ?? []), { flag, at: new Date().toISOString(), ...data }];
  await fsp.writeFile(file, JSON.stringify(session, null, 2));
  await appendSessionLog(pid, { source: 'runner', event_type: 'session_flag', data: { flag, ...data } });
};

// ── Code version of each site (audit B7) ─────────────────────────────────────
// Data files that change during a session are not counted as code changes.
const DATA_PATH = /(^|\/)(database\/|study\/sessions\/|eyetracker\/(raw\/|eye_data\.json|eye_live\.json|eye_baseline\.json|aoi_definitions\.json|eyetracker\.log|session\.lock)|dist\/)/;
const codeVersions = () => Object.fromEntries(Object.entries(SITE_REPOS).map(([site, dir]) => {
  try {
    const commit = execFileSync('git', ['-C', dir, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const changed = execFileSync('git', ['-C', dir, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' })
      .split(/\r?\n/).filter(Boolean).map((l) => l.slice(3)).filter((f) => !DATA_PATH.test(f));
    return [site, { commit, uncommitted_code_files: changed }];
  } catch (err) {
    return [site, { commit: null, error: err.message.split('\n')[0] }];
  }
}));

// ── Recording devices ────────────────────────────────────────────────────────
// The recorder runs for the whole session, receives every phase marker, and
// writes raw samples stamped with this computer's clock.
//   eye  GP3 via Gazepoint Control → eyetracker/raw/<pid>_*.csv (+ live load windows)
// Mouse data needs no device process: the shops log it with every other event.

const DEVICES = {
  eye: {
    label: 'GP3 eye tracker',
    script: EYE_SCRIPT,
    lock: EYE_LOCK, // TechBuy checks this so it does not start a second tracker
    args: (pid) => [
      '--output-dir', EYE_DIR,
      '--participant', pid,
      '--baseline-seconds', String(PHASE0.eyeBaselineSeconds),
      '--fresh-baseline',
      '--auto-calibrate',
    ],
    readyOn: 'device_ready',
    failOn: { start_failed: 'Could not connect to Gazepoint Control — is it running and calibrated?',
              connection_failed: 'Could not connect to Gazepoint Control' },
  },
};

const devices = Object.fromEntries(Object.keys(DEVICES).map((kind) => [kind, {
  process: null,
  status: { running: false, ready: false, baseline_complete: false, last_error: null, last: null },
  pendingMarkers: new Map(),
}]));

const startDevice = (kind, pid) => {
  const def = DEVICES[kind];
  const dev = devices[kind];
  if (dev.process) return { started: false, reason: 'already running' };
  if (!fs.existsSync(def.script)) return { started: false, reason: `missing ${def.script}` };

  dev.status = { running: true, ready: false, baseline_complete: false, last_error: null, last: null, calibration: null };
  dev.process = spawn(PYTHON, [def.script, ...def.args(pid)], { cwd: REPO_DIR, stdio: ['pipe', 'pipe', 'pipe'] });
  if (def.lock) fs.writeFileSync(def.lock, JSON.stringify({ pid: dev.process.pid, participant: pid, started: Date.now() }));

  let buffer = '';
  dev.process.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop();
    lines.filter(Boolean).forEach((line) => {
      if (!line.startsWith('[STATUS]')) return;
      let status;
      try {
        status = JSON.parse(line.slice(9));
      } catch {
        return;
      }
      if (status.type === def.readyOn) dev.status.ready = true;
      if (status.type === 'baseline_complete') dev.status.baseline_complete = true;
      if (status.type === 'disconnected') dev.status.ready = false;
      if (def.failOn[status.type]) dev.status.last_error = def.failOn[status.type];
      if (status.type === 'marker') dev.pendingMarkers.get(status.data?.label)?.(status.data?.epoch_ms);
      if (status.type === 'calibration') {
        dev.status.calibration = status.data ?? null;
        fsp.writeFile(path.join(sessionDir(pid), 'calibration.json'), JSON.stringify({
          received_at: new Date().toISOString(), thresholds: QUALITY, ...status.data,
        }, null, 2)).catch(() => {});
      }
      if (status.type === 'luminance') {
        dev.status.luminance = status.data ?? null;
        if (!status.data?.ok) addSessionFlag(pid, 'no_luminance', { error: status.data?.error ?? null }).catch(() => {});
      }
      appendSessionLog(pid, { source: 'eyetracker', event_type: `${kind}_${status.type}`, data: status.data ?? null }).catch(() => {});
    });
  });
  dev.process.stderr.on('data', (chunk) => process.stderr.write(`[${kind}] ${chunk}`));
  dev.process.on('close', (code) => {
    dev.status.running = false;
    dev.status.ready = false;
    dev.process = null;
    if (def.lock) {
      try { fs.unlinkSync(def.lock); } catch { /* already gone */ }
    }
    appendSessionLog(pid, { source: 'runner', event_type: `${kind}_process_exit`, code }).catch(() => {});
  });
  return { started: true };
};

/** Writes a marker into one device's raw file and measures its clock offset to Node. */
const markDevice = (kind, label) => new Promise((resolve) => {
  const dev = devices[kind];
  const sentAt = Date.now();
  if (!dev.process?.stdin) {
    resolve({ label, written: false, sent_epoch_ms: sentAt });
    return;
  }
  const timeout = setTimeout(() => {
    dev.pendingMarkers.delete(label);
    resolve({ label, written: true, acknowledged: false, sent_epoch_ms: sentAt });
  }, 1500);
  dev.pendingMarkers.set(label, (deviceEpochMs) => {
    clearTimeout(timeout);
    dev.pendingMarkers.delete(label);
    const receivedAt = Date.now();
    resolve({
      label,
      written: true,
      acknowledged: true,
      sent_epoch_ms: sentAt,
      device_epoch_ms: deviceEpochMs,
      ack_epoch_ms: receivedAt,
      // Device clock minus the midpoint of the round trip on Node's clock.
      offset_ms: deviceEpochMs - (sentAt + receivedAt) / 2,
      round_trip_ms: receivedAt - sentAt,
    });
  });
  dev.process.stdin.write(`${JSON.stringify({ type: 'mark', label })}\n`);
});

/** Marks every running device; returns { eye: {...} }. */
const markAll = async (label) => {
  const entries = await Promise.all(Object.keys(DEVICES).map(async (kind) => [kind, await markDevice(kind, label)]));
  return Object.fromEntries(entries);
};

const stopDevice = (kind) => {
  const dev = devices[kind];
  if (!dev.process) return false;
  try { dev.process.stdin.write(`${JSON.stringify({ type: 'stop' })}\n`); } catch { /* ignore */ }
  const proc = dev.process;
  setTimeout(() => { try { proc.kill('SIGTERM'); } catch { /* gone */ } }, 1500);
  return true;
};

const stopAllDevices = () => Object.keys(DEVICES).forEach(stopDevice);

const readEyeEntries = () => {
  try {
    return JSON.parse(fs.readFileSync(EYE_DATA_FILE, 'utf8')).entries ?? [];
  } catch {
    return [];
  }
};

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/** Per-participant reference: mean load score at rest vs during arithmetic. */
const computeLoadReference = ({ restStart, restEnd, arithStart, arithEnd }) => {
  const windows = readEyeEntries().filter((e) => !e.eye_data?.is_baseline && typeof e.epoch_ms === 'number');
  const inRange = (from, to) => windows
    .filter((e) => e.epoch_ms > from && e.epoch_ms <= to)
    .map((e) => e.eye_data.cognitive_load_score)
    .filter((v) => typeof v === 'number'); // invalid windows (tracking lost) have no score
  const restScores = inRange(restStart + PHASE0.eyeBaselineSeconds * 1000, restEnd);
  const arithScores = inRange(arithStart, arithEnd);
  const restMean = mean(restScores);
  const arithMean = mean(arithScores);
  return {
    rest_mean: restMean,
    arith_mean: arithMean,
    rest_windows: restScores.length,
    arith_windows: arithScores.length,
    usable: restMean !== null && arithMean !== null && arithMean - restMean > 0.05,
    computed_at: new Date().toISOString(),
  };
};

// ── HTTP ─────────────────────────────────────────────────────────────────────
const sendJson = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const readBody = (req) => new Promise((resolve, reject) => {
  let data = '';
  req.on('data', (chunk) => { data += chunk; });
  req.on('end', () => {
    try { resolve(data ? JSON.parse(data) : {}); } catch (err) { reject(err); }
  });
  req.on('error', reject);
});

const STATIC_TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const routes = {
  'GET /api/config': async () => ({
    phases: current.phases ?? PHASES,
    phase0: PHASE0,
    quality: QUALITY,
    current,
    devices: Object.fromEntries(Object.entries(DEVICES).map(([kind, def]) => [kind, def.label])),
  }),

  // Creates the participant's shop login in UnifiedDatabase.csv through
  // TechBuy's create-user endpoint (the shops read the same database).
  // The password is generated here and shown once to the experimenter; it is
  // not written to the session log.
  'POST /api/participant-login': async ({ age, gender, role }) => {
    if (!current.participantId) return { status: 400, body: { error: 'Start the session first' } };
    if (!age || !gender || !role) return { status: 400, body: { error: 'Age, gender and role are required' } };
    const password = String(Math.floor(100000 + Math.random() * 900000));
    let data;
    try {
      const res = await fetch('http://localhost:5182/api/create-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Age, gender and role stay in this session's folder only (session.json);
        // the shared login database gets placeholders (audit B11).
        body: JSON.stringify({
          Password: password,
          Age: '0',
          Gender: 'not stored',
          Role: 'participant',
          'Pupil Baseline': '0',
          participantId: current.participantId,
        }),
      });
      data = await res.json();
      if (!res.ok || !data?.success) throw new Error(data?.error ?? `HTTP ${res.status}`);
    } catch (err) {
      return { status: 502, body: { error: `Could not create the login (is TechBuy running on 5182?): ${err.message}` } };
    }
    const file = path.join(sessionDir(current.participantId), 'session.json');
    const session = JSON.parse(await fsp.readFile(file, 'utf8'));
    session.login_key = data.key;
    session.demographics = { age: Number(age), gender, role };
    await fsp.writeFile(file, JSON.stringify(session, null, 2));
    await appendSessionLog(current.participantId, {
      source: 'runner', event_type: 'participant_login_created', data: { login_key: data.key },
    });
    return { key: data.key, password };
  },

  'POST /api/session/start': async ({ participantId, browserEpochMs }) => {
    const pid = safeId(participantId);
    const allocation = readAllocations().get(pid);
    if (!allocation) {
      return { status: 404, body: { error: `${pid || '(empty)'} is not in randomization.csv or randomization_pilot.csv` } };
    }
    const dir = sessionDir(pid);
    if (fs.existsSync(path.join(dir, 'session.json'))) {
      return { status: 409, body: { error: `A session for ${pid} already exists in ${dir}. Use a new ID or move that folder.` } };
    }
    await fsp.mkdir(dir, { recursive: true });
    const now = Date.now();
    current.participantId = pid;
    current.phase = 0;
    const shopOrder = allocation.shop_order || 'bag_first';
    current.phases = phasesFor(shopOrder);
    const session = {
      participant_id: pid,
      allocation_list: allocation.list,
      shop_order: shopOrder,
      phase_sites: Object.fromEntries(current.phases.map((p) => [p.phase, p.site])),
      started_at: new Date(now).toISOString(),
      server_epoch_ms: now,
      browser_epoch_ms: browserEpochMs ?? null,
      browser_minus_server_ms: browserEpochMs ? browserEpochMs - now : null,
      platform: process.platform,
      runner_started_at: RUNNER_STARTED_AT,
      code_versions: codeVersions(),
      flags: [],
    };
    await fsp.writeFile(path.join(dir, 'session.json'), JSON.stringify(session, null, 2));
    await appendSessionLog(pid, { source: 'runner', event_type: 'session_start', data: session });
    const uncommitted = Object.entries(session.code_versions)
      .filter(([, v]) => v.uncommitted_code_files?.length)
      .map(([site, v]) => `${site}: ${v.uncommitted_code_files.length} uncommitted code file(s)`);
    return {
      participantId: pid,
      phases: current.phases,
      showTrustItems: allocation.arm !== 'none',
      codeVersions: session.code_versions,
      codeWarning: uncommitted.length ? `Code is not frozen — ${uncommitted.join('; ')}` : null,
    };
  },

  'POST /api/session/event': async ({ eventType, phase, data, browserEpochMs }) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    if (typeof phase === 'number') current.phase = phase;
    let marker = null;
    if (data?.eyeMarker) marker = await markAll(data.eyeMarker);
    await appendSessionLog(current.participantId, {
      source: 'runner',
      event_type: eventType,
      browser_epoch_ms: browserEpochMs ?? null,
      data: data ?? null,
      device_markers: marker,
    });
    return { ok: true, marker: marker?.eye ?? null, markers: marker };
  },

  'POST /api/device/start': async ({ kind }) => {
    if (!current.participantId) return { status: 400, body: { error: 'Start the session first' } };
    if (!DEVICES[kind]) return { status: 400, body: { error: `unknown device ${kind}` } };
    const result = startDevice(kind, current.participantId);
    await appendSessionLog(current.participantId, { source: 'runner', event_type: `${kind}_start_requested`, data: result });
    return result;
  },

  'GET /api/device/status': async () => {
    const entries = readEyeEntries().filter((e) => !e.eye_data?.is_baseline);
    const latest = entries[entries.length - 1] ?? null;
    const since = Date.now() - QUALITY.windowSeconds * 1000;
    const recent = entries.filter((e) => typeof e.epoch_ms === 'number' && e.epoch_ms >= since);
    const avg = (key) => (recent.length
      ? recent.reduce((s, e) => s + (e.eye_data?.[key] ?? 0), 0) / recent.length : null);
    const pupil = avg('pupil_valid_fraction');
    const cal = devices.eye.status.calibration;
    return {
      eye: {
        ...devices.eye.status,
        latest_epoch_ms: latest?.epoch_ms ?? null,
        windows: entries.length,
        quality: {
          windows: recent.length,
          pupil_valid: pupil,
          gaze_valid: avg('gaze_valid_fraction'),
          ok: recent.length >= QUALITY.minWindows && pupil !== null && pupil >= QUALITY.minPupilValid,
        },
        calibration_ok: cal
          ? (cal.average_error_px ?? Infinity) <= QUALITY.maxCalibrationErrorPx
            && (cal.valid_points ?? 0) >= QUALITY.minCalibrationPoints
          : null,
      },
    };
  },

  // Sites must be served from a build (vite preview), not the hot-reloading dev
  // server: a code change during a session silently changed open pages (audit B7).
  'GET /api/sites': async () => Promise.all(PHASES.map(async (p) => {
    try {
      const res = await fetch(p.url, { cache: 'no-store' });
      if (!res.ok) return { ...p, up: false };
      // The dev server serves its HMR client as JavaScript; a preview server
      // answers the same path with the app's index.html.
      const dev = await fetch(`${p.url}@vite/client`, { cache: 'no-store' })
        .then((r) => r.ok && /javascript/.test(r.headers.get('content-type') ?? ''))
        .catch(() => false);
      return { ...p, up: true, mode: dev ? 'dev' : 'built' };
    } catch {
      return { ...p, up: false };
    }
  })),

  'POST /api/session/flag': async ({ flag, reason }) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    if (!flag || !String(reason ?? '').trim()) return { status: 400, body: { error: 'flag and reason are required' } };
    await addSessionFlag(current.participantId, String(flag), { reason: String(reason).trim() });
    return { ok: true };
  },

  'POST /api/device/stop': async ({ kind }) => ({ stopped: DEVICES[kind] ? stopDevice(kind) : false }),

  // Skipping the eye tracker needs a written reason; the session is then
  // flagged "no gaze" and is not used for any gaze or pupil analysis (audit B6).
  'POST /api/device/skipped': async ({ kind, reason }) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    if (String(reason ?? '').trim().length < 5) return { status: 400, body: { error: 'Write the reason for skipping' } };
    await appendSessionLog(current.participantId, { source: 'runner', event_type: `${kind}_skipped`, data: { reason } });
    await addSessionFlag(current.participantId, `${kind}_skipped`, { reason: String(reason).trim(), data_status: 'no_gaze' });
    return { ok: true };
  },

  'POST /api/load-reference': async (window) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    const reference = computeLoadReference(window);
    await fsp.writeFile(
      path.join(sessionDir(current.participantId), 'load_reference.json'),
      JSON.stringify({ ...reference, window }, null, 2)
    );
    await appendSessionLog(current.participantId, { source: 'runner', event_type: 'load_reference', data: reference });
    return reference;
  },

  // Pre-questionnaire (Phase 0, before the rest period): vision correction,
  // handedness, shopping habits, prior purchases per product type (audit D12).
  'POST /api/pre-questionnaire': async (answers) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    const file = path.join(sessionDir(current.participantId), 'pre_questionnaire.json');
    await fsp.writeFile(file, JSON.stringify({ submitted_at: new Date().toISOString(), ...answers }, null, 2));
    await appendSessionLog(current.participantId, { source: 'runner', event_type: 'pre_questionnaire_submitted' });
    return { ok: true };
  },

  'POST /api/questionnaire': async (answers) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    const file = path.join(sessionDir(current.participantId), 'questionnaire.json');
    await fsp.writeFile(file, JSON.stringify({ submitted_at: new Date().toISOString(), ...answers }, null, 2));
    await appendSessionLog(current.participantId, { source: 'runner', event_type: 'questionnaire_submitted' });
    return { ok: true };
  },

  // Raw NASA-TLX + satisfaction after each site (Schmutz et al., 2009: subjective
  // load differed between shops and tracked completion time and satisfaction).
  'POST /api/site-ratings': async (ratings) => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    const file = path.join(sessionDir(current.participantId), 'site_ratings.json');
    let existing = [];
    try { existing = JSON.parse(await fsp.readFile(file, 'utf8')); } catch { /* first site */ }
    existing.push({ submitted_at: new Date().toISOString(), ...ratings });
    await fsp.writeFile(file, JSON.stringify(existing, null, 2));
    await appendSessionLog(current.participantId, { source: 'runner', event_type: 'site_ratings_submitted', data: ratings });
    return { ok: true };
  },

  'POST /api/session/end': async () => {
    if (!current.participantId) return { status: 400, body: { error: 'No active session' } };
    const markers = await markAll('session_end');
    await appendSessionLog(current.participantId, { source: 'runner', event_type: 'session_end', device_markers: markers });
    stopAllDevices();
    // Nothing from this participant may carry over to the next one (audit B5).
    setTimeout(() => {
      [EYE_BASELINE_FILE, EYE_LIVE_FILE].forEach((f) => { try { fs.unlinkSync(f); } catch { /* not there */ } });
    }, 2500);
    const pid = current.participantId;
    current.participantId = null;
    current.phase = 0;
    current.phases = null;
    return { ok: true, participantId: pid };
  },
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const handler = routes[`${req.method} ${url.pathname}`];
  try {
    if (handler) {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const result = await handler(body);
      if (result?.status) sendJson(res, result.status, result.body);
      else sendJson(res, 200, result);
      return;
    }
    const file = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file)) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': STATIC_TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Session runner on http://localhost:${PORT}`);
  console.log(`Sessions are written to ${SESSIONS_DIR}`);
});

const shutdown = () => {
  stopAllDevices();
  setTimeout(() => process.exit(0), 1800);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
