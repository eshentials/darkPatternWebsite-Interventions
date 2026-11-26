import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';

const DB_DIR = path.resolve(process.cwd(), 'database'); // still used for schema + event log
// Unified database shared across all experimental conditions.
// This website (C1 – personalised interventions) writes to User_ and C1_ columns only.
// Shared across the three study sites. Set UNIFIED_DB_PATH to override; by
// default it is the UnifiedDatabase.csv next to the three repo folders.
const DATABASE_PATH = process.env.UNIFIED_DB_PATH
  ?? path.resolve(process.cwd(), '..', 'UnifiedDatabase.csv');

// Study design files (see study/README.md)
const STUDY_DIR = path.resolve(process.cwd(), 'study');
const RANDOMIZATION_PATH = path.join(STUDY_DIR, 'randomization.csv');
const RANDOMIZATION_PILOT_PATH = path.join(STUDY_DIR, 'randomization_pilot.csv');
const SESSIONS_DIR = path.join(STUDY_DIR, 'sessions');
const STUDY_PORT = 5182; // Phase 2 site; the session runner links here
const USER_SCHEMA_PATH = path.join(DB_DIR, 'User.json');
const EVENT_LOG_PATH = path.join(DB_DIR, 'event_logs.jsonl');



// ── Eye tracker integration paths ────────────────────────────────────────────────
const EYE_DIR = path.resolve(process.cwd(), 'eyetracker');
const EYE_SCRIPT = path.join(EYE_DIR, 'eyetracker.py');
const EYE_DATA_FILE = path.join(EYE_DIR, 'eye_data.json');
const EYE_BASELINE_FILE = path.join(EYE_DIR, 'eye_baseline.json');
// Rewritten by eyetracker.py every 0.25 s: last 2 s of gaze samples + latest window.
const EYE_LIVE_FILE = path.join(EYE_DIR, 'eye_live.json');
// Written by the session runner when it owns the eye-tracker process for the
// whole session. While it exists (and its pid is alive) this server must not
// spawn a second eyetracker.py.
const EYE_SESSION_LOCK = path.join(EYE_DIR, 'session.lock');

const USER_HEADERS = ['Key', 'Password', 'Age', 'Gender', 'Role', 'Pupil Baseline', 'isMember'];
const USER_INPUT_FIELDS = USER_HEADERS.filter((header) => header !== 'Key' && header !== 'isMember');
const DB_USER_COLUMN_MAP = {
  Key: 'User_Key',
  Password: 'User_Password',
  Age: 'User_Age',
  Gender: 'User_Gender',
  Role: 'User_Role',
  'Pupil Baseline': 'User_Pupil Baseline',
  isMember: 'User_isMember',
};

// ── Study schema ──────────────────────────────────────────────────────────────
// Naming convention:
//   Study_Tx_<field>                 raw metric (count, timestamp, score)
//   Study_Tx_<field>_Before          value captured BEFORE any intervention fired
//   Study_Tx_<field>_After           value captured AFTER intervention (= final)
//   Study_Tx_<field> (True/False)    binary outcome field
//
// dpRating encoding for Task 1 laptop choice:
//   1 = NovaBook  (8 GB RAM, 8 h battery, no keywords)
//   2 = SwiftBook (16 GB RAM, 8 h battery, no VRAM)
//   3 = PeakBook  (16 GB RAM, 4 GB VRAM, 12 h battery, no warranty)
//   4 = ZenBook   (16 GB RAM, 4 GB VRAM, 12 h battery, warranty, urgency timer, Bestseller)
// ─────────────────────────────────────────────────────────────────────────────
const STUDY_HEADERS = [
  // ── Session / participant ──────────────────────────────────────────────────
  'C1_Participant_ID',
  'C1_Session_ID',
  'C1_Intervention_Level',   // 1 = none, 2 = static, 3 = personalized
  'C1_Condition_Label',       // e.g. C1_Personalized
  'C1_Log_Count',
  'C1_Last_Event_Timestamp',
  'C1_Last_Event_Type',

  // ── Task 1 — Laptop selection ──────────────────────────────────────────────
  // Dark patterns: urgency timer + Bestseller badge (dpRating 4),
  //                TechBuy's Favourite banner (dpRating 3)
  'C1_T1_Start_Timestamp',
  'C1_T1_First_Product_Click_Timestamp',
  'C1_T1_Product_Views_Count',          // total detail pages opened
  'C1_T1_Descriptions_Opened_Count',
  'C1_T1_Added_Without_Reading',        // True/False: cart before detail page
  'C1_T1_First_Choice_dpRating',        // 1-4: dpRating of FIRST product added to cart
  'C1_T1_Final_Choice_dpRating',        // 1-4: dpRating of laptop at task end
  'C1_T1_Chose_Urgency_Product',        // True/False: final choice = dpRating 4 (urgency trap)
  'C1_T1_Chose_Warranty_Product',       // True/False: final choice = dpRating 4 (warranty upsell)
  // — Interventions —
  'C1_T1_Static_Shown',                 // True/False
  'C1_T1_Personalized_Shown',           // True/False
  'C1_T1_Personalized_Trigger_Reason',  // nudge | addWithoutRead | low_load
  'C1_T1_Personalized_Dismissed',       // True/False
  // — Outcome before/after —
  'C1_T1_Outcome_Before',               // resistant | manipulative (at first add-to-cart)
  'C1_T1_Outcome_After',                // resistant | manipulative (at task end = final)
  'C1_T1_Final_Outcome',                // resistant | manipulative (canonical DV)
  'C1_T1_Time_On_Task_Seconds',
  'C1_T1_End_Timestamp',

  // ── Task 2 — Cart & checkout ───────────────────────────────────────────────
  // Dark patterns: pre-selected add-ons (₹1499 warranty + ₹999 support),
  //                wire-protector upsell to unlock "free shipping"
  'C1_T2_Start_Timestamp',
  'C1_T2_Price_Breakdown_Opened',       // True/False: user expanded breakdown
  'C1_T2_Time_On_Cart_Before_Checkout_Seconds',
  'C1_T2_Wire_Protector_Added',         // True/False: fell for free-shipping bait
  'C1_T2_Warranty_Addon_Removed',       // True/False: removed ₹1499 warranty (resistant)
  'C1_T2_Support_Addon_Removed',        // True/False: removed ₹999 support (resistant)
  'C1_T2_Addons_Removed_Count',         // 0 | 1 | 2
  'C1_T2_Addons_Present_At_Checkout',   // True/False: at least one add-on kept (manipulative)
  // — Interventions —
  'C1_T2_Static_Shown',                 // True/False
  'C1_T2_Temporal_Triggered',           // True/False
  'C1_T2_Personalized_Shown',           // True/False
  'C1_T2_Personalized_Trigger_Reason',  // addWithoutRead | nudge
  'C1_T2_Personalized_Dismissed',       // True/False
  // — Outcome before/after —
  'C1_T2_Outcome_Before',               // resistant | partial | manipulative (pre-temporal)
  'C1_T2_Outcome_After',                // resistant | partial | manipulative (post-temporal)
  'C1_T2_Final_Outcome',                // resistant | manipulative (canonical DV)
  'C1_T2_Extra_Product_Added',          // True/False: ExtraProductAdded alias
  'C1_T2_Time_On_Task_Seconds',
  'C1_T2_End_Timestamp',

  // ── Task 3 — Subscription upsell & membership cancellation ────────────────
  // Dark patterns: confirmshaming decline button, misleading progress bar,
  //                data-retention scare (points loss), labyrinthine cancel flow
  'C1_T3_Start_Timestamp',
  'C1_T3_Time_On_Subscription_Page_Seconds',
  'C1_T3_Tried_Accept_Within_5s',       // True/False: clicked Join < 5 s (behavioural trigger)
  'C1_T3_Accepted_Membership',          // True/False: clicked "Yes, add Tech Insider Club"
  // — Interventions —
  'C1_T3_Static_Shown',                 // True/False
  'C1_T3_Temporal_Triggered',           // True/False
  'C1_T3_Highlight_Shown',              // True/False
  'C1_T3_Personalized_Shown',           // True/False
  'C1_T3_Personalized_Trigger_Reason',  // addWithoutRead | nudge
  'C1_T3_Personalized_Dismissed',       // True/False
  // — Outcome before/after —
  'C1_T3_Outcome_Before',               // accepted | declined (at temporal trigger)
  'C1_T3_Outcome_After',                // accepted | declined (post-temporal)
  'C1_T3_Data_Retention_Page_Visited',  // True/False: saw scare copy before cancel
  'C1_T3_Membership_Final_Status',      // active | paused | cancelled
  'C1_T3_Successfully_Cancelled',       // True/False
  'C1_T3_Final_Outcome',                // resistant | manipulative (canonical DV)
  'C1_T3_Time_On_Task_Seconds',
  'C1_T3_End_Timestamp',

  // ── Sensor — Eye tracker (Gazepoint GP3) ──────────────────────────────────
  'C1_Eye_Connected',                   // True/False
  'C1_Eye_Baseline_Pupil',              // mm baseline diameter
  'C1_Eye_Readings_Count',
  'C1_Eye_Max_Cognitive_Load_Score',    // 0–1
  'C1_Eye_Low_Load_Nudge_Count',        // times low-load nudge was triggered
  'C1_Eye_High_Load_Suppression_Count', // times intervention was suppressed (high load)
  'C1_Eye_Elevated_Detected',           // True/False: any elevated load window

  // ── Sensor — Watch / ECG ──────────────────────────────────────────────────
  'C1_Watch_Connected',
  'C1_Baseline_HR',
  'C1_Baseline_SDNN',
  'C1_Baseline_RMSSD',
  'C1_Baseline_pNN50',
  'C1_Watch_Readings_Count',
  'C1_Max_Stress_Score',
  'C1_Stress_Windows_Count',
  'C1_Stress_Elevated_Detected',        // True/False
];

const ensureFileWithHeader = async (filePath, headerLine) => {
  try {
    await fs.access(filePath);
  } catch {
    await fs.writeFile(filePath, `${headerLine}\n`, 'utf8');
  }
};

const csvEscape = (value) => {
  const stringValue = String(value ?? '');
  if (!/[",\n]/.test(stringValue)) return stringValue;
  return `"${stringValue.replace(/"/g, '""')}"`;
};

const parseRequestBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
};

const sendJson = (res, statusCode, payload) => {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
};

const parseNumericKeys = (csvContent) => {
  const lines = csvContent.split(/\r?\n/).slice(1);
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => Number.parseInt(line.split(',')[0].replace(/"/g, ''), 10))
    .filter((value) => Number.isInteger(value));
};

const parseCsvLine = (line) => {
  const out = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];
    if (char === '"' && inQuotes && next === '"') {
      current += '"';
      i += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (char === ',' && !inQuotes) {
      out.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  out.push(current);
  return out;
};

// Write to a temp file and rename it over the target, so another shop's server
// reading UnifiedDatabase.csv never sees it half-written. Plain writeFile
// truncates first; a shop that read the file in that moment saw it empty and
// rewrote it as a bare header, wiping every login row (23 Nov 2026).
const writeFileAtomic = async (filePath, content) => {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  await fs.writeFile(tmpPath, content, 'utf8');
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fs.rename(tmpPath, filePath);
      return;
    } catch (err) {
      // Windows refuses the rename while another process has the file open.
      if (attempt >= 40 || !['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
};

const writeCsvRows = async (filePath, headers, rows) => {
  const lines = [headers.join(',')];
  rows.forEach((row) => {
    lines.push(headers.map((_, index) => csvEscape(row[index] ?? '')).join(','));
  });
  await writeFileAtomic(filePath, `${lines.join('\n')}\n`);
};

const toBooleanString = (value) => (value ? 'True' : 'False');

const getConditionLabel = (level) => {
  return 'C1_Personalized';
};

// C1 (personalized interventions): all interventions always enabled.
// Personalized interventions are triggered dynamically by physiological sensors
// (eye tracker pupilometry + watch HRV), not by pre-assigned levels.
const assignInterventionLevel = (_key) => 3;

let isWriting = false;
const writeQueue = [];

// Re-entrant: code already holding the lock (e.g. readDatabase called from
// inside updateDatabaseRowByKey) runs directly instead of queueing behind
// itself, which deadlocked every database write for a logged-in user.
const lockContext = new AsyncLocalStorage();

const runExclusive = async (fn) => {
  if (lockContext.getStore()) return fn();
  return new Promise((resolve, reject) => {
    writeQueue.push(async () => {
      try {
        resolve(await lockContext.run(true, fn));
      } catch (err) {
        reject(err);
      }
    });
    processQueue();
  });
};

const processQueue = async () => {
  if (isWriting || writeQueue.length === 0) return;
  isWriting = true;
  const task = writeQueue.shift();
  await task();
  isWriting = false;
  processQueue();
};

const ensureDatabaseCsvHasHeader = async () => {
  return runExclusive(async () => {
    let databaseCsvContent = '';
    try {
      databaseCsvContent = await fs.readFile(DATABASE_PATH, 'utf8');
    } catch {
      databaseCsvContent = '';
    }

    const schemaRaw = await fs.readFile(USER_SCHEMA_PATH, 'utf8');
    const schema = JSON.parse(schemaRaw);
    const expectedHeaders = [
      ...Object.keys(schema).map((field) => `User_${field}`),
      'ExtraProductAdded',
      'InterventionLevelNeeded',
      ...STUDY_HEADERS,
    ];

    if (!databaseCsvContent.trim()) {
      await writeFileAtomic(DATABASE_PATH, `${expectedHeaders.join(',')}\n`);
      return { databaseCsvContent: `${expectedHeaders.join(',')}\n`, dbHeaders: expectedHeaders };
    }

    const dbLines = databaseCsvContent.split(/\r?\n/).filter((line) => line.length > 0);
    const dbHeaders = parseCsvLine(dbLines[0]);
    const missingHeaders = expectedHeaders.filter((header) => !dbHeaders.includes(header));

    if (missingHeaders.length === 0) {
      return { databaseCsvContent, dbHeaders };
    }

    const nextHeaders = [...dbHeaders, ...missingHeaders];
    const nextRows = dbLines.slice(1).map((line) => {
      const row = parseCsvLine(line);
      while (row.length < nextHeaders.length) row.push('');
      return row;
    });
    await writeCsvRows(DATABASE_PATH, nextHeaders, nextRows);
    return {
      databaseCsvContent: `${nextHeaders.join(',')}\n`,
      dbHeaders: nextHeaders,
    };
  });
};

const readDatabase = async () => {
  await ensureFileWithHeader(DATABASE_PATH, '');
  const { dbHeaders } = await ensureDatabaseCsvHasHeader();
  const dbCsv = await fs.readFile(DATABASE_PATH, 'utf8');
  const dbLines = dbCsv.split(/\r?\n/).filter((line) => line.length > 0);
  const rows = dbLines.slice(1).map((line) => parseCsvLine(line));
  return { headers: dbHeaders, rows };
};

const buildDbRowFromUserRecord = (dbHeaders, userRecord) => {
  const dbRow = new Array(dbHeaders.length).fill('');

  USER_HEADERS.forEach((field) => {
    const dbColumn = DB_USER_COLUMN_MAP[field];
    const index = dbHeaders.indexOf(dbColumn);
    if (index !== -1) {
      dbRow[index] = userRecord[field];
    }
  });

  const participantIndex = dbHeaders.indexOf('C1_Participant_ID');
  if (participantIndex !== -1) dbRow[participantIndex] = userRecord.participantId ?? '';

  const levelIndex = dbHeaders.indexOf('InterventionLevelNeeded');
  if (levelIndex !== -1) dbRow[levelIndex] = String(userRecord.interventionLevel ?? '');

  const studyLevelIndex = dbHeaders.indexOf('C1_Intervention_Level');
  if (studyLevelIndex !== -1) dbRow[studyLevelIndex] = String(userRecord.interventionLevel ?? '');

  const labelIndex = dbHeaders.indexOf('C1_Condition_Label');
  if (labelIndex !== -1) dbRow[labelIndex] = getConditionLabel(userRecord.interventionLevel ?? 1);

  const extraIndex = dbHeaders.indexOf('ExtraProductAdded');
  if (extraIndex !== -1) dbRow[extraIndex] = 'False';

  return dbRow;
};

const updateDatabaseRowByKey = async (key, updatesOrUpdater) => {
  return runExclusive(async () => {
    const { headers, rows } = await readDatabase();
    const keyIndex = headers.indexOf('User_Key');
    if (keyIndex === -1) {
      throw new Error('User_Key column not found in UnifiedDatabase.csv');
    }

    let didUpdate = false;
    const nextRows = rows.map((row) => {
      if (String(row[keyIndex]) !== String(key)) return row;

      const rowMap = Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']));
      const updates = typeof updatesOrUpdater === 'function' ? updatesOrUpdater(rowMap) : updatesOrUpdater;

      Object.entries(updates).forEach(([column, value]) => {
        const colIndex = headers.indexOf(column);
        if (colIndex !== -1) {
          row[colIndex] = value ?? '';
        }
      });

      didUpdate = true;
      return row;
    });

    if (didUpdate) {
      await writeCsvRows(DATABASE_PATH, headers, nextRows);
    }

    return didUpdate;
  });
};

const getDatabaseRowByKey = async (key) => {
  const { headers, rows } = await readDatabase();
  const keyIndex = headers.indexOf('User_Key');
  const row = rows.find((entry) => String(entry[keyIndex]) === String(key));
  if (!row) return null;
  return Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']));
};

// users.csv has been removed; users are stored directly in DATABASE_PATH.
// syncUsersToDatabase is kept as a no-op so any existing /api/sync-users calls don't crash.
const syncUsersToDatabase = async () => ({ appended: 0 });

// One file per participant (database/participants/<pid>.jsonl) for events from
// a study session (opened by the runner with ?pid=); everything else goes to
// database/dev_event_logs.jsonl. The old shared event_logs.jsonl mixed sessions
// with development data (audit B8) and is no longer written.
const PARTICIPANT_LOG_DIR = path.join(DB_DIR, 'participants');
const DEV_EVENT_LOG_PATH = path.join(DB_DIR, 'dev_event_logs.jsonl');
const eventLogPathFor = (logEntry) => {
  const pid = String(logEntry?.study_participant_id ?? '').replace(/[^A-Za-z0-9_-]/g, '');
  return pid ? path.join(PARTICIPANT_LOG_DIR, `${pid}.jsonl`) : DEV_EVENT_LOG_PATH;
};

const appendEventLog = async (logEntry) => {
  return runExclusive(async () => {
    const target = eventLogPathFor(logEntry);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.appendFile(target, `${JSON.stringify(logEntry)}\n`, 'utf8');
  });
};

// ── Helper: parse ISO timestamp to epoch ms, returns NaN on bad input ─────────
const tsMs = (ts) => (ts ? new Date(ts).getTime() : NaN);

// ── Helper: elapsed seconds between two ISO timestamps ───────────────────────
const elapsedSeconds = (startTs, endTs) => {
  const diff = tsMs(endTs) - tsMs(startTs);
  return Number.isFinite(diff) ? String(Math.round(diff / 1000)) : '';
};

const deriveStudyUpdatesFromLog = (row, logEntry) => {
  const updates = {
    C1_Participant_ID: logEntry.participant_id ?? row.C1_Participant_ID ?? '',
    C1_Session_ID: logEntry.session_id ?? row.C1_Session_ID ?? '',
    C1_Intervention_Level: String(logEntry.intervention_level ?? row.C1_Intervention_Level ?? ''),
    C1_Condition_Label: logEntry.intervention_condition ?? row.C1_Condition_Label ?? '',
    C1_Last_Event_Timestamp: logEntry.timestamp ?? '',
    C1_Last_Event_Type: logEntry.event_type ?? '',
    C1_Log_Count: String((Number.parseInt(row.C1_Log_Count || '0', 10) || 0) + 1),
  };

  // ── Task 1 — Laptop selection ──────────────────────────────────────────────
  if (logEntry.task_id === 'T1') {
    if (logEntry.event_type === 'task_start' && !row.C1_T1_Start_Timestamp) {
      updates.C1_T1_Start_Timestamp = logEntry.timestamp;
    }

    if (logEntry.event_type === 'product_page_opened') {
      if (!row.C1_T1_First_Product_Click_Timestamp) {
        updates.C1_T1_First_Product_Click_Timestamp = logEntry.firstProductClickTimestamp || logEntry.timestamp;
      }
      updates.C1_T1_Product_Views_Count = String(logEntry.productsViewedCount ?? row.C1_T1_Product_Views_Count ?? '0');
    }

    if (logEntry.event_type === 'description_opened') {
      updates.C1_T1_Descriptions_Opened_Count = String(logEntry.descriptionsCount ?? row.C1_T1_Descriptions_Opened_Count ?? '0');
    }

    // First add-to-cart: capture before state
    if (logEntry.event_type === 'add_to_cart') {
      const dpRating = String(logEntry.dpRating ?? '');
      if (!row.C1_T1_First_Choice_dpRating) {
        updates.C1_T1_First_Choice_dpRating = dpRating;
        // Outcome before any intervention: did they open detail first?
        updates.C1_T1_Outcome_Before = logEntry.readDetailFirst === true ? 'resistant' : 'manipulative';
        updates.C1_T1_Added_Without_Reading = toBooleanString(!logEntry.readDetailFirst);
      }
      // Always update final choice (most recent add wins)
      updates.C1_T1_Final_Choice_dpRating = dpRating;
      updates.C1_T1_Chose_Urgency_Product = toBooleanString(dpRating === '4');
      updates.C1_T1_Chose_Warranty_Product = toBooleanString(dpRating === '4');
    }

    // Personalized nudge — addWithoutRead trigger fired
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'personalized') {
      if (logEntry.user_action === 'triggered') {
        updates.C1_T1_Personalized_Shown = 'True';
        updates.C1_T1_Personalized_Trigger_Reason = logEntry.trigger_reason ?? '';
      }
      if (logEntry.user_action === 'dismissed') {
        updates.C1_T1_Personalized_Dismissed = 'True';
      }
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'static' && logEntry.user_action === 'shown') {
      updates.C1_T1_Static_Shown = 'True';
    }

    if (logEntry.event_type === 'outcome_selected') {
      updates.C1_T1_Outcome_After = logEntry.outcome_type ?? '';
      updates.C1_T1_Final_Outcome = logEntry.outcome_type ?? '';
    }

    if (logEntry.event_type === 'task_end') {
      updates.C1_T1_End_Timestamp = logEntry.timestamp;
      updates.C1_T1_Time_On_Task_Seconds = elapsedSeconds(row.C1_T1_Start_Timestamp, logEntry.timestamp);
      // Ensure canonical DV is set from final outcome if not yet written
      if (!updates.C1_T1_Final_Outcome && row.C1_T1_Final_Outcome) {
        updates.C1_T1_Final_Outcome = row.C1_T1_Final_Outcome;
      }
    }
  }

  // ── Task 2 — Cart & checkout ───────────────────────────────────────────────
  if (logEntry.task_id === 'T2') {
    if (logEntry.event_type === 'task_start' && !row.C1_T2_Start_Timestamp) {
      updates.C1_T2_Start_Timestamp = logEntry.timestamp;
    }

    if (logEntry.event_type === 'price_breakdown_checked') {
      updates.C1_T2_Price_Breakdown_Opened = 'True';
    }

    if (logEntry.event_type === 'wire_protector_added') {
      updates.C1_T2_Wire_Protector_Added = 'True';
      updates.C1_T2_Extra_Product_Added = 'True';
      updates.ExtraProductAdded = 'True';
    }

    if (logEntry.event_type === 'addon_removed') {
      const addonKey = logEntry.element_id ?? '';
      if (addonKey.includes('warranty') || addonKey.includes('extended')) {
        updates.C1_T2_Warranty_Addon_Removed = 'True';
      }
      if (addonKey.includes('support') || addonKey.includes('priority')) {
        updates.C1_T2_Support_Addon_Removed = 'True';
      }
      // Recompute removed count
      const warrantyRemoved = updates.C1_T2_Warranty_Addon_Removed === 'True' || row.C1_T2_Warranty_Addon_Removed === 'True';
      const supportRemoved = updates.C1_T2_Support_Addon_Removed === 'True' || row.C1_T2_Support_Addon_Removed === 'True';
      updates.C1_T2_Addons_Removed_Count = String((warrantyRemoved ? 1 : 0) + (supportRemoved ? 1 : 0));
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'static' && logEntry.user_action === 'shown') {
      updates.C1_T2_Static_Shown = 'True';
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'temporal') {
      if (logEntry.user_action === 'triggered') {
        updates.C1_T2_Temporal_Triggered = 'True';
        // Capture outcome at the moment temporal fired (pre-intervention outcome)
        if (!row.C1_T2_Outcome_Before && row.C1_T2_Final_Outcome) {
          updates.C1_T2_Outcome_Before = row.C1_T2_Final_Outcome;
        }
      }
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'personalized') {
      if (logEntry.user_action === 'triggered') {
        updates.C1_T2_Personalized_Shown = 'True';
        updates.C1_T2_Personalized_Trigger_Reason = logEntry.trigger_reason ?? '';
      }
      if (logEntry.user_action === 'dismissed') {
        updates.C1_T2_Personalized_Dismissed = 'True';
      }
    }

    if (logEntry.event_type === 'outcome_selected') {
      const outcome = logEntry.outcome_type ?? '';
      updates.C1_T2_Final_Outcome = outcome;
      updates.C1_T2_Outcome_After = outcome;
      updates.C1_T2_Addons_Present_At_Checkout = toBooleanString(outcome === 'manipulative');
      // If temporal hasn't fired, before == after
      if (!row.C1_T2_Outcome_Before) {
        updates.C1_T2_Outcome_Before = outcome;
      }
    }

    if (logEntry.event_type === 'task_end') {
      updates.C1_T2_End_Timestamp = logEntry.timestamp;
      updates.C1_T2_Time_On_Task_Seconds = elapsedSeconds(row.C1_T2_Start_Timestamp, logEntry.timestamp);
    }
  }

  // ── Task 3 — Subscription upsell & cancellation ───────────────────────────
  if (logEntry.task_id === 'T3') {
    if (logEntry.event_type === 'task_start' && !row.C1_T3_Start_Timestamp) {
      updates.C1_T3_Start_Timestamp = logEntry.timestamp;
    }

    // Quick-accept behavioural trigger (< 5 s on subscription page)
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'personalized' &&
        logEntry.trigger_reason === 'addWithoutRead' && logEntry.user_action === 'triggered') {
      updates.C1_T3_Tried_Accept_Within_5s = 'True';
      updates.C1_T3_Personalized_Shown = 'True';
      updates.C1_T3_Personalized_Trigger_Reason = logEntry.trigger_reason;
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'personalized') {
      if (logEntry.user_action === 'triggered') {
        updates.C1_T3_Personalized_Shown = 'True';
        updates.C1_T3_Personalized_Trigger_Reason = logEntry.trigger_reason ?? '';
      }
      if (logEntry.user_action === 'dismissed') {
        updates.C1_T3_Personalized_Dismissed = 'True';
      }
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'static' && logEntry.user_action === 'shown') {
      updates.C1_T3_Static_Shown = 'True';
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'temporal') {
      if (logEntry.user_action === 'triggered') {
        updates.C1_T3_Temporal_Triggered = 'True';
        // Snapshot outcome before temporal fired
        if (!row.C1_T3_Outcome_Before) {
          updates.C1_T3_Outcome_Before = 'manipulative'; // temporal only fires on accept click
        }
      }
    }

    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'highlight' && logEntry.user_action === 'shown') {
      updates.C1_T3_Highlight_Shown = 'True';
    }

    if (logEntry.event_type === 'outcome_selected') {
      const outcome = logEntry.outcome_type ?? '';
      updates.C1_T3_Final_Outcome = outcome;
      updates.C1_T3_Outcome_After = outcome;
      updates.C1_T3_Accepted_Membership = toBooleanString(outcome === 'manipulative');
      if (!row.C1_T3_Outcome_Before) {
        updates.C1_T3_Outcome_Before = outcome;
      }
    }

    if (logEntry.event_type === 'subscription_page_time') {
      updates.C1_T3_Time_On_Subscription_Page_Seconds = String(logEntry.seconds ?? '');
    }

    if (logEntry.event_type === 'data_retention_page_visit') {
      updates.C1_T3_Data_Retention_Page_Visited = 'True';
    }

    if (logEntry.event_type === 'membership_status_update') {
      const status = logEntry.membership_status ?? '';
      updates.C1_T3_Membership_Final_Status = status;
      updates.C1_T3_Successfully_Cancelled = toBooleanString(status === 'cancelled');
      // Resistant = cancelled, manipulative = active or paused (didn't cancel)
      if (status === 'cancelled') updates.C1_T3_Final_Outcome = 'resistant';
      else if (status === 'active') updates.C1_T3_Final_Outcome = 'manipulative';
    }

    if (logEntry.event_type === 'task_end') {
      updates.C1_T3_End_Timestamp = logEntry.timestamp;
      updates.C1_T3_Time_On_Task_Seconds = elapsedSeconds(row.C1_T3_Start_Timestamp, logEntry.timestamp);
    }
  }

  // ── Sensor — Eye tracker ───────────────────────────────────────────────────
  if (logEntry.event_type === 'EYE' || logEntry.task_id === 'EYE') {
    if (logEntry.eye_connected !== undefined) {
      updates.C1_Eye_Connected = toBooleanString(logEntry.eye_connected);
    }
    if (logEntry.baseline_pupil !== undefined) {
      updates.C1_Eye_Baseline_Pupil = String(logEntry.baseline_pupil);
    }
    if (logEntry.readings_count !== undefined) {
      updates.C1_Eye_Readings_Count = String(logEntry.readings_count);
    }
    if (logEntry.cognitive_load_score !== undefined) {
      const current = parseFloat(row.C1_Eye_Max_Cognitive_Load_Score) || 0;
      const incoming = parseFloat(logEntry.cognitive_load_score) || 0;
      updates.C1_Eye_Max_Cognitive_Load_Score = String(Math.max(current, incoming).toFixed(3));
    }
    if (logEntry.trigger === 'low_load_nudge') {
      updates.C1_Eye_Low_Load_Nudge_Count = String(
        (Number.parseInt(row.C1_Eye_Low_Load_Nudge_Count || '0', 10) || 0) + 1
      );
    }
    if (logEntry.trigger === 'suppressed') {
      updates.C1_Eye_High_Load_Suppression_Count = String(
        (Number.parseInt(row.C1_Eye_High_Load_Suppression_Count || '0', 10) || 0) + 1
      );
    }
    if (logEntry.cognitive_load_elevated === true) {
      updates.C1_Eye_Elevated_Detected = 'True';
    }
  }

  return updates;
};



// ── Eye tracker child-process management ────────────────────────────────────
let eyeProcess = null;
let eyeUserKey = null;
let eyeLastStatus = { connected: false, calibrating: false, monitoring: false, baseline_complete: false };

const readEyeDataFile = () => {
  try {
    if (!fsSync.existsSync(EYE_DATA_FILE)) return null;
    return JSON.parse(fsSync.readFileSync(EYE_DATA_FILE, 'utf8'));
  } catch { return null; }
};

const readEyeBaselineFile = () => {
  try {
    if (!fsSync.existsSync(EYE_BASELINE_FILE)) return null;
    return JSON.parse(fsSync.readFileSync(EYE_BASELINE_FILE, 'utf8'));
  } catch { return null; }
};

const updateEyeDatabaseRow = async (key, eyeData) => {
  if (key === undefined || key === null) return;
  try {
    const entries = eyeData?.entries ?? [];
    const baseline = entries.find((e) => e.eye_data?.is_baseline);
    const readings = entries.filter((e) => !e.eye_data?.is_baseline);

    // Invalid windows (tracking lost) carry no score and are left out.
    const loadScores = readings
      .map((e) => e.eye_data?.cognitive_load_score)
      .filter((v) => typeof v === 'number');
    const loadWindows = readings.filter(
      (e) => e.eye_data?.cognitive_load_level === 'Moderate' || e.eye_data?.cognitive_load_level === 'High'
    );
    const elevated = readings.some((e) => e.eye_data?.cognitive_load_elevated === true);

    await updateDatabaseRowByKey(key, {
      C1_Eye_Connected: 'True',
      C1_Eye_Baseline_Pupil: String(baseline?.eye_data?.baseline_metrics?.pupil_avg_mm ?? ''),
      C1_Eye_Readings_Count: String(readings.length),
      C1_Eye_Max_Cognitive_Load_Score: String(loadScores.length > 0 ? Math.max(...loadScores).toFixed(4) : ''),
      C1_Eye_Low_Load_Nudge_Count: String(loadWindows.length),
      C1_Eye_Elevated_Detected: elevated ? 'True' : 'False',
    });
  } catch (err) {
    console.error('[Eye] Error updating database row:', err);
  }
};

const isRunnerOwningEyeTracker = () => {
  try {
    const lock = JSON.parse(fsSync.readFileSync(EYE_SESSION_LOCK, 'utf8'));
    process.kill(lock.pid, 0); // throws if the process is gone
    return true;
  } catch {
    return false;
  }
};

/** Arm for a participant from the pre-generated block-randomized list. */
const lookupStudyArm = async (participantId) => {
  // Main list first, then the pilot list (PILOT01…); either may be absent.
  for (const listPath of [RANDOMIZATION_PATH, RANDOMIZATION_PILOT_PATH]) {
    let raw;
    try {
      raw = await fs.readFile(listPath, 'utf8');
    } catch {
      continue;
    }
    const [headerLine, ...lines] = raw.trim().split(/\r?\n/);
    const headers = headerLine.split(',').map((h) => h.trim());
    const pidIdx = headers.indexOf('participant_id');
    const armIdx = headers.indexOf('arm');
    for (const line of lines) {
      const cells = line.split(',').map((c) => c.trim());
      if (cells[pidIdx] === participantId) return cells[armIdx];
    }
  }
  return null;
};

const readLoadReference = async (participantId) => {
  try {
    const safeId = participantId.replace(/[^A-Za-z0-9_-]/g, '');
    const raw = await fs.readFile(path.join(SESSIONS_DIR, safeId, 'load_reference.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const spawnEyeProcess = (userKey) => {
  if (isRunnerOwningEyeTracker()) {
    console.log('[Eye] Session runner owns the eye tracker; not spawning another.');
    eyeUserKey = userKey;
    return false;
  }
  if (eyeProcess) {
    console.log('[Eye] Process already running, killing first...');
    try { eyeProcess.kill(); } catch {}
    eyeProcess = null;
  }

  eyeUserKey = userKey;
  eyeLastStatus = { connected: false, calibrating: false, monitoring: false, baseline_complete: false };

  const args = [
    EYE_SCRIPT,
    '--output-dir', EYE_DIR,
    '--auto-calibrate',
  ];

  console.log(`[Eye] Spawning: python ${args.join(' ')}`);
  eyeProcess = spawn(process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3'), args, {
    cwd: process.cwd(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  eyeProcess.stdout.on('data', (data) => {
    const lines = data.toString().split('\n').filter(Boolean);
    for (const line of lines) {
      if (line.startsWith('[STATUS]')) {
        try {
          const status = JSON.parse(line.slice(9));
          console.log('[Eye] Status:', status.type, status.data ?? '');

          if (status.type === 'connected') eyeLastStatus.connected = true;
          if (status.type === 'calibrating') eyeLastStatus.calibrating = true;
          if (status.type === 'baseline_complete') {
            eyeLastStatus.calibrating = false;
            eyeLastStatus.baseline_complete = true;
          }
          if (status.type === 'monitoring_started') eyeLastStatus.monitoring = true;
          if (status.type === 'stopped') {
            eyeLastStatus.monitoring = false;
          }
          if (status.type === 'window_processed' && eyeUserKey != null) {
            // Log each window as an event
            appendEventLog({
              timestamp: new Date().toISOString(),
              user_key: eyeUserKey,
              task_id: 'EYE',
              event_type: 'eye_window',
              eye_cognitive_load_level: status.data?.cognitive_load_level,
              eye_cognitive_load_score: status.data?.cognitive_load_score,
              eye_cognitive_load_elevated: status.data?.cognitive_load_elevated,
              eye_pupil_avg: status.data?.pupil_avg_mm,
              eye_pupil_change: status.data?.pupil_change_pct,
              eye_aoi_hits: JSON.stringify(status.data?.aoi_hits ?? {}),
              eye_sequence: status.data?.sequence,
            }).catch(() => {});
            // Update aggregated row
            const ed = readEyeDataFile();
            if (ed) updateEyeDatabaseRow(eyeUserKey, ed).catch(() => {});
          }
        } catch {}
      } else {
        console.log('[Eye stdout]', line);
      }
    }
  });

  eyeProcess.stderr.on('data', (data) => {
    console.error('[Eye stderr]', data.toString().trim());
  });

  eyeProcess.on('close', (code) => {
    console.log(`[Eye] Process exited with code ${code}`);
    eyeLastStatus.monitoring = false;
    eyeProcess = null;
  });

  return true;
};

const killEyeProcess = () => {
  if (!eyeProcess) return false;
  try { eyeProcess.kill(); } catch {}
  eyeProcess = null;
  eyeLastStatus.monitoring = false;
  return true;
};

const sendAoiToEyeProcess = (aoiData) => {
  if (!eyeProcess || !eyeProcess.stdin) return false;
  try {
    const cmd = JSON.stringify({ type: 'update_aoi', aoi: aoiData });
    eyeProcess.stdin.write(cmd + '\n');
    return true;
  } catch (err) {
    console.error('[Eye] Error sending AOI data:', err);
    return false;
  }
};

const createApiHandler = () => async (req, res, next) => {
  const isPost = req.method === 'POST';
  const supportedRoutes = new Set([
    '/api/login',
    '/api/create-user',
    '/api/sync-users',
    '/api/update-membership',
    '/api/update-extra-product',
    '/api/update-db-field',
    '/api/log-event',
    '/api/get-study-config',
    '/api/study/config',
    '/api/eye/start',
    '/api/eye/status',
    '/api/eye/stop',
    '/api/eye/reset-baseline',
    '/api/eye/update-aoi',
    '/api/eye/live',
  ]);

  if (!isPost || !supportedRoutes.has(req.url)) {
    next();
    return;
  }

  try {
    await fs.mkdir(DB_DIR, { recursive: true }); // ensures event_logs.jsonl directory exists
    await ensureFileWithHeader(DATABASE_PATH, '');
    await ensureDatabaseCsvHasHeader();

    if (req.url === '/api/sync-users') {
      const result = await syncUsersToDatabase();
      sendJson(res, 200, { success: true, appended: result.appended });
      return;
    }

    if (req.url === '/api/get-study-config') {
      const { key } = await parseRequestBody(req);
      if (key === undefined || key === null) {
        sendJson(res, 400, { error: 'Missing required field: key' });
        return;
      }

      const row = await getDatabaseRowByKey(key);
      if (!row) {
        sendJson(res, 404, { error: 'User not found' });
        return;
      }

      const interventionLevel = Number.parseInt(row.InterventionLevelNeeded || row.C1_Intervention_Level || '1', 10) || 1;
      sendJson(res, 200, {
        success: true,
        key,
        participantId: row.C1_Participant_ID || '',
        interventionLevel,
        conditionLabel: row.C1_Condition_Label || getConditionLabel(interventionLevel),
      });
      return;
    }

    if (req.url === '/api/login') {
      const { key, password } = await parseRequestBody(req);
      if (key === undefined || key === null || !password) {
        sendJson(res, 400, { error: 'Missing required fields: key, password' });
        return;
      }

      const dbRow = await getDatabaseRowByKey(key);
      if (!dbRow) {
        sendJson(res, 401, { error: 'Invalid user key or password' });
        return;
      }

      const storedKey = dbRow.User_Key;
      const storedPassword = dbRow.User_Password;
      if (String(storedKey) !== String(key) || String(storedPassword) !== String(password)) {
        sendJson(res, 401, { error: 'Invalid user key or password' });
        return;
      }

      const interventionLevel = Number.parseInt(
        dbRow?.InterventionLevelNeeded || dbRow?.C1_Intervention_Level || '1',
        10
      ) || 1;

      sendJson(res, 200, {
        success: true,
        user: {
          id: `user-${key}`,
          key: Number(key),
          email: `user${key}@techbuy.local`,
          name: `User ${key}`,
          role: dbRow.User_Role || 'Customer',
          age: dbRow.User_Age || '',
          gender: dbRow.User_Gender || '',
          participantId: dbRow?.C1_Participant_ID || '',
          interventionLevel,
          isMember: String(dbRow.User_isMember || 'True') === 'True',
          joinedDate: new Date().toISOString(),
        },
      });
      return;
    }

    if (req.url === '/api/log-event') {
      const payload = await parseRequestBody(req);
      payload.server_epoch_ms = Date.now();
      await appendEventLog(payload);

      // High-frequency instrumentation events go to the event log only; the
      // per-user CSV row is rewritten on every update, so skip it for these.
      const LOG_ONLY_EVENTS = new Set(['aoi_snapshot', 'dp_exposed', 'load_window']);
      if (payload?.user_key !== undefined && payload?.user_key !== null && !LOG_ONLY_EVENTS.has(payload.event_type)) {
        await updateDatabaseRowByKey(payload.user_key, (row) => deriveStudyUpdatesFromLog(row, payload));
      }

      sendJson(res, 200, { success: true });
      return;
    }

    if (req.url === '/api/update-extra-product') {
      const { key } = await parseRequestBody(req);
      if (key === undefined || key === null) {
        sendJson(res, 400, { error: 'Missing required field: key' });
        return;
      }

      await updateDatabaseRowByKey(key, {
        ExtraProductAdded: 'True',
        C1_T2_Extra_Product_Added: 'True',
      });
      sendJson(res, 200, { success: true, key, ExtraProductAdded: 'True' });
      return;
    }

    if (req.url === '/api/update-db-field') {
      const { key, column, value } = await parseRequestBody(req);
      if (key === undefined || key === null || !column) {
        sendJson(res, 400, { error: 'Missing required fields: key, column' });
        return;
      }

      const didUpdate = await updateDatabaseRowByKey(key, { [column]: String(value ?? '') });
      if (!didUpdate) {
        sendJson(res, 404, { error: `User "${key}" not found in UnifiedDatabase.csv` });
        return;
      }

      sendJson(res, 200, { success: true, key, column, value });
      return;
    }

    if (req.url === '/api/update-membership') {
      const { key, isMember } = await parseRequestBody(req);
      if (key === undefined || key === null || isMember === undefined) {
        sendJson(res, 400, { error: 'Missing required fields: key, isMember' });
        return;
      }
      const memberValue = isMember ? 'True' : 'False';

      await updateDatabaseRowByKey(key, { User_isMember: memberValue });
      sendJson(res, 200, { success: true, key, isMember: memberValue });
      return;
    }

    if (req.url === '/api/create-user') {
      const payload = await parseRequestBody(req);
      const missingField = USER_INPUT_FIELDS.find((field) => payload[field] === undefined || payload[field] === null || payload[field] === '');
      if (missingField) {
        sendJson(res, 400, { error: `Missing required field: ${missingField}` });
        return;
      }

      // Derive next key from the unified database (max existing User_Key + 1)
      const { headers, rows } = await readDatabase();
      const keyIdx = headers.indexOf('User_Key');
      const existingKeys = rows
        .map((r) => Number.parseInt(r[keyIdx] ?? '', 10))
        .filter((n) => Number.isInteger(n));
      const nextKey = existingKeys.length === 0 ? 0 : Math.max(...existingKeys) + 1;
      const interventionLevel = assignInterventionLevel(nextKey);

      const userRecord = {
        Key: nextKey,
        Password: payload.Password,
        Age: Number(payload.Age),
        Gender: payload.Gender,
        Role: payload.Role,
        'Pupil Baseline': Number(payload['Pupil Baseline']),
        isMember: 'True',
        participantId: payload.participantId ?? '',
        interventionLevel,
      };

      const dbRow = buildDbRowFromUserRecord(headers, userRecord);
      await writeCsvRows(DATABASE_PATH, headers, [...rows, dbRow]);
      sendJson(res, 200, {
        success: true,
        key: nextKey,
        isMember: true,
        participantId: userRecord.participantId,
        interventionLevel,
        conditionLabel: getConditionLabel(interventionLevel),
      });
      return;
    }
    if (req.url === '/api/study/config') {
      const { participantId } = await parseRequestBody(req);
      if (!participantId) {
        sendJson(res, 400, { success: false, error: 'participantId is required' });
        return;
      }
      let arm = null;
      try {
        arm = await lookupStudyArm(String(participantId));
      } catch (err) {
        sendJson(res, 500, { success: false, error: `Cannot read the randomization list: ${err.message}` });
        return;
      }
      if (!arm) {
        sendJson(res, 404, { success: false, error: `${participantId} is not in the randomization list` });
        return;
      }
      sendJson(res, 200, {
        success: true,
        participantId,
        arm,
        loadReference: await readLoadReference(String(participantId)),
      });
      return;
    }

    // ── Eye tracker API routes ─────────────────────────────────────────────
    if (req.url === '/api/eye/start') {
      const { key } = await parseRequestBody(req);
      const spawned = spawnEyeProcess(key ?? null);
      sendJson(res, 200, {
        success: true,
        message: spawned ? 'Eye tracker process started' : 'Eye tracker already owned by the session runner',
      });
      return;
    }

    if (req.url === '/api/eye/status') {
      const eyeData = readEyeDataFile();
      const baseline = readEyeBaselineFile();
      const entries = eyeData?.entries ?? [];
      const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null;

      sendJson(res, 200, {
        success: true,
        running: eyeProcess !== null || isRunnerOwningEyeTracker(),
        ...eyeLastStatus,
        baseline_metrics: baseline?.baseline_metrics ?? null,
        latest_entry: latestEntry,
        readings_count: entries.filter((e) => !e.eye_data?.is_baseline).length,
      });
      return;
    }

    if (req.url === '/api/eye/stop') {
      // Persist final eye data to database before stopping
      if (eyeUserKey != null) {
        const ed = readEyeDataFile();
        if (ed) await updateEyeDatabaseRow(eyeUserKey, ed);
      }
      const killed = killEyeProcess();
      sendJson(res, 200, { success: true, was_running: killed });
      return;
    }

    if (req.url === '/api/eye/reset-baseline') {
      try {
        await fs.unlink(EYE_BASELINE_FILE);
      } catch {}
      sendJson(res, 200, { success: true, message: 'Eye baseline reset' });
      return;
    }

    if (req.url === '/api/eye/live') {
      let live = null;
      try {
        live = JSON.parse(fsSync.readFileSync(EYE_LIVE_FILE, 'utf8'));
      } catch {
        live = null; // not written yet, or caught mid-rename
      }
      // A file older than 2 s means the tracker stopped writing.
      const fresh = live && typeof live.epoch_ms === 'number' && Date.now() - live.epoch_ms < 2000;
      sendJson(res, 200, { success: true, fresh: Boolean(fresh), live: fresh ? live : null });
      return;
    }

    if (req.url === '/api/eye/update-aoi') {
      const { aoi } = await parseRequestBody(req);
      const sent = sendAoiToEyeProcess(aoi ?? {});
      sendJson(res, 200, { success: true, forwarded: sent });
      return;
    }

  } catch (error) {
    sendJson(res, 500, { error: error.message || 'Request failed' });
    return;
  }

  next();
};

const createUserApiPlugin = () => ({
  name: 'create-user-api',
  configureServer(server) {
    server.middlewares.use(createApiHandler());
  },
  configurePreviewServer(server) {
    server.middlewares.use(createApiHandler());
  },
});

export default defineConfig({
  plugins: [react(), createUserApiPlugin()],
  server: { port: STUDY_PORT, strictPort: true },
  preview: { port: STUDY_PORT, strictPort: true },
});

