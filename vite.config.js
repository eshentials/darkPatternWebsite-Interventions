import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const DB_DIR = path.resolve(process.cwd(), 'database');
const USER_CSV_PATH = path.join(DB_DIR, 'users.csv');
const DATABASE_CSV_PATH = path.join(DB_DIR, 'database.csv');
const USER_SCHEMA_PATH = path.join(DB_DIR, 'User.json');
const EVENT_LOG_PATH = path.join(DB_DIR, 'event_logs.jsonl');

// ── Watch integration paths ──────────────────────────────────────────────
const WATCH_DIR = path.resolve(process.cwd(), 'watch');
const WATCH_SCRIPT = path.join(WATCH_DIR, 'watch.py');
const WATCH_DATA_FILE = path.join(WATCH_DIR, 'watch_data.json');
const WATCH_BASELINE_FILE = path.join(WATCH_DIR, 'baseline_calibration.json');

// ── Eye tracker integration paths ────────────────────────────────────────────────
const EYE_DIR = path.resolve(process.cwd(), 'eyetracker');
const EYE_SCRIPT = path.join(EYE_DIR, 'eyetracker.py');
const EYE_DATA_FILE = path.join(EYE_DIR, 'eye_data.json');
const EYE_BASELINE_FILE = path.join(EYE_DIR, 'eye_baseline.json');

const USER_HEADERS = ['Key', 'Password', 'Age', 'Gender', 'Role', 'PPG Base', 'Pupil Baseline', 'isMember'];
const USER_INPUT_FIELDS = USER_HEADERS.filter((header) => header !== 'Key' && header !== 'isMember');
const DB_USER_COLUMN_MAP = {
  Key: 'User_Key',
  Password: 'User_Password',
  Age: 'User_Age',
  Gender: 'User_Gender',
  Role: 'User_Role',
  'PPG Base': 'User_PPG Base',
  'Pupil Baseline': 'User_Pupil Baseline',
  isMember: 'User_isMember',
};

const STUDY_HEADERS = [
  'Study_Participant_ID',
  'Study_Session_ID',
  'Study_Intervention_Level',
  'Study_Condition_Label',
  'Study_Log_Count',
  'Study_Last_Event_Timestamp',
  'Study_Last_Event_Type',
  'Study_T1_Start_Timestamp',
  'Study_T1_First_Product_Click',
  'Study_T1_Product_Views',
  'Study_T1_Descriptions_Opened',
  'Study_T1_Static_Shown',
  'Study_T1_Personalized_Triggered',
  'Study_T1_Final_Outcome',
  'Study_T1_End_Timestamp',
  'Study_T2_Start_Timestamp',
  'Study_T2_Price_Breakdown_Checked',
  'Study_T2_Extra_Product_Added',
  'Study_T2_Addons_Selected_At_Continue',
  'Study_T2_Static_Shown',
  'Study_T2_Temporal_Triggered',
  'Study_T2_Final_Outcome',
  'Study_T2_End_Timestamp',
  'Study_T3_Start_Timestamp',
  'Study_T3_Static_Shown',
  'Study_T3_Temporal_Triggered',
  'Study_T3_Highlight_Shown',
  'Study_T3_Final_Outcome',
  'Study_T3_End_Timestamp',
  // Watch / HRV columns
  'Study_Watch_Connected',
  'Study_Baseline_HR',
  'Study_Baseline_SDNN',
  'Study_Baseline_RMSSD',
  'Study_Baseline_pNN50',
  'Study_Watch_Readings_Count',
  'Study_Max_Stress_Score',
  'Study_Stress_Windows_Count',
  'Study_Stress_Elevated_Detected',
  // Eye tracker / Pupilometry columns
  'Study_Eye_Connected',
  'Study_Eye_Baseline_Pupil',
  'Study_Eye_Readings_Count',
  'Study_Max_Cognitive_Load',
  'Study_Cognitive_Load_Windows',
  'Study_Eye_Elevated_Detected',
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

const writeCsvRows = async (filePath, headers, rows) => {
  const lines = [headers.join(',')];
  rows.forEach((row) => {
    lines.push(headers.map((_, index) => csvEscape(row[index] ?? '')).join(','));
  });
  await fs.writeFile(filePath, `${lines.join('\n')}\n`, 'utf8');
};

const toBooleanString = (value) => (value ? 'True' : 'False');

const getConditionLabel = (level) => {
  return 'C1_Personalized';
};

// C1 (personalized interventions): all interventions always enabled.
// Personalized interventions are triggered dynamically by physiological sensors
// (eye tracker pupilometry + watch HRV), not by pre-assigned levels.
const assignInterventionLevel = (_key) => 3;

const ensureDatabaseCsvHasHeader = async () => {
  let databaseCsvContent = '';
  try {
    databaseCsvContent = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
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
    await fs.writeFile(DATABASE_CSV_PATH, `${expectedHeaders.join(',')}\n`, 'utf8');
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
  await writeCsvRows(DATABASE_CSV_PATH, nextHeaders, nextRows);
  return {
    databaseCsvContent: `${nextHeaders.join(',')}\n`,
    dbHeaders: nextHeaders,
  };
};

const readDatabase = async () => {
  await ensureFileWithHeader(DATABASE_CSV_PATH, '');
  const { dbHeaders } = await ensureDatabaseCsvHasHeader();
  const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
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

  const participantIndex = dbHeaders.indexOf('Study_Participant_ID');
  if (participantIndex !== -1) dbRow[participantIndex] = userRecord.participantId ?? '';

  const levelIndex = dbHeaders.indexOf('InterventionLevelNeeded');
  if (levelIndex !== -1) dbRow[levelIndex] = String(userRecord.interventionLevel ?? '');

  const studyLevelIndex = dbHeaders.indexOf('Study_Intervention_Level');
  if (studyLevelIndex !== -1) dbRow[studyLevelIndex] = String(userRecord.interventionLevel ?? '');

  const labelIndex = dbHeaders.indexOf('Study_Condition_Label');
  if (labelIndex !== -1) dbRow[labelIndex] = getConditionLabel(userRecord.interventionLevel ?? 1);

  const extraIndex = dbHeaders.indexOf('ExtraProductAdded');
  if (extraIndex !== -1) dbRow[extraIndex] = 'False';

  return dbRow;
};

const updateDatabaseRowByKey = async (key, updatesOrUpdater) => {
  const { headers, rows } = await readDatabase();
  const keyIndex = headers.indexOf('User_Key');
  if (keyIndex === -1) {
    throw new Error('User_Key column not found in database.csv');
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
    await writeCsvRows(DATABASE_CSV_PATH, headers, nextRows);
  }

  return didUpdate;
};

const getDatabaseRowByKey = async (key) => {
  const { headers, rows } = await readDatabase();
  const keyIndex = headers.indexOf('User_Key');
  const row = rows.find((entry) => String(entry[keyIndex]) === String(key));
  if (!row) return null;
  return Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']));
};

const syncUsersToDatabase = async () => {
  await ensureFileWithHeader(USER_CSV_PATH, USER_HEADERS.join(','));
  await ensureFileWithHeader(DATABASE_CSV_PATH, '');

  const userCsvContent = await fs.readFile(USER_CSV_PATH, 'utf8');
  const userLines = userCsvContent.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (userLines.length <= 1) {
    return { appended: 0 };
  }

  const userHeader = parseCsvLine(userLines[0]);
  const userRecords = userLines.slice(1).map((line) => {
    const row = parseCsvLine(line);
    const record = {};
    userHeader.forEach((field, index) => {
      record[field] = row[index] ?? '';
    });
    return record;
  });

  const { headers, rows } = await readDatabase();
  const keyIndex = headers.indexOf('User_Key');
  const existingKeys = new Set(rows.map((row) => row[keyIndex]).filter(Boolean));

  const missingRows = userRecords
    .filter((record) => !existingKeys.has(String(record.Key ?? '')))
    .map((record) => {
      const key = Number.parseInt(record.Key, 10);
      return buildDbRowFromUserRecord(headers, {
        Key: key,
        Password: record.Password ?? '',
        Age: Number(record.Age),
        Gender: record.Gender ?? '',
        Role: record.Role ?? '',
        'PPG Base': Number(record['PPG Base']),
        'Pupil Baseline': Number(record['Pupil Baseline']),
        isMember: record.isMember ?? 'True',
        participantId: '',
        interventionLevel: assignInterventionLevel(key),
      });
    });

  if (missingRows.length > 0) {
    await writeCsvRows(DATABASE_CSV_PATH, headers, [...rows, ...missingRows]);
  }

  return { appended: missingRows.length };
};

const appendEventLog = async (logEntry) => {
  await ensureFileWithHeader(EVENT_LOG_PATH, '');
  await fs.appendFile(EVENT_LOG_PATH, `${JSON.stringify(logEntry)}\n`, 'utf8');
};

const deriveStudyUpdatesFromLog = (row, logEntry) => {
  const updates = {
    Study_Participant_ID: logEntry.participant_id ?? row.Study_Participant_ID ?? '',
    Study_Session_ID: logEntry.session_id ?? row.Study_Session_ID ?? '',
    Study_Intervention_Level: String(logEntry.intervention_level ?? row.Study_Intervention_Level ?? ''),
    Study_Condition_Label: logEntry.intervention_condition ?? row.Study_Condition_Label ?? '',
    Study_Last_Event_Timestamp: logEntry.timestamp ?? '',
    Study_Last_Event_Type: logEntry.event_type ?? '',
    Study_Log_Count: String((Number.parseInt(row.Study_Log_Count || '0', 10) || 0) + 1),
  };

  if (logEntry.task_id === 'T1') {
    if (logEntry.event_type === 'task_start') {
      updates.Study_T1_Start_Timestamp = logEntry.timestamp;
    }
    if (logEntry.event_type === 'product_page_opened') {
      if (!row.Study_T1_First_Product_Click) {
        updates.Study_T1_First_Product_Click = logEntry.firstProductClickTimestamp || logEntry.timestamp;
      }
      updates.Study_T1_Product_Views = String(logEntry.productsViewedCount ?? row.Study_T1_Product_Views ?? '');
    }
    if (logEntry.event_type === 'description_opened') {
      updates.Study_T1_Descriptions_Opened = String(logEntry.descriptionsCount ?? row.Study_T1_Descriptions_Opened ?? '');
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'static' && logEntry.user_action === 'shown') {
      updates.Study_T1_Static_Shown = 'True';
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'personalized' && logEntry.user_action === 'triggered') {
      updates.Study_T1_Personalized_Triggered = 'True';
    }
    if (logEntry.event_type === 'outcome_selected') {
      updates.Study_T1_Final_Outcome = logEntry.outcome_type ?? '';
    }
    if (logEntry.event_type === 'task_end') {
      updates.Study_T1_End_Timestamp = logEntry.timestamp;
    }
  }

  if (logEntry.task_id === 'T2') {
    if (logEntry.event_type === 'task_start') {
      updates.Study_T2_Start_Timestamp = logEntry.timestamp;
    }
    if (logEntry.event_type === 'price_breakdown_checked') {
      updates.Study_T2_Price_Breakdown_Checked = 'True';
    }
    if (logEntry.event_type === 'wire_protector_added') {
      updates.Study_T2_Extra_Product_Added = 'True';
      updates.ExtraProductAdded = 'True';
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'static' && logEntry.user_action === 'shown') {
      updates.Study_T2_Static_Shown = 'True';
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'temporal' && logEntry.user_action === 'triggered') {
      updates.Study_T2_Temporal_Triggered = 'True';
    }
    if (logEntry.event_type === 'outcome_selected') {
      updates.Study_T2_Final_Outcome = logEntry.outcome_type ?? '';
      updates.Study_T2_Addons_Selected_At_Continue = toBooleanString(logEntry.outcome_type === 'manipulative');
    }
    if (logEntry.event_type === 'task_end') {
      updates.Study_T2_End_Timestamp = logEntry.timestamp;
    }
  }

  if (logEntry.task_id === 'T3') {
    if (logEntry.event_type === 'task_start') {
      updates.Study_T3_Start_Timestamp = logEntry.timestamp;
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'static' && logEntry.user_action === 'shown') {
      updates.Study_T3_Static_Shown = 'True';
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'temporal' && logEntry.user_action === 'triggered') {
      updates.Study_T3_Temporal_Triggered = 'True';
    }
    if (logEntry.event_type === 'intervention_event' && logEntry.intervention_type === 'highlight' && logEntry.user_action === 'shown') {
      updates.Study_T3_Highlight_Shown = 'True';
    }
    if (logEntry.event_type === 'outcome_selected') {
      updates.Study_T3_Final_Outcome = logEntry.outcome_type ?? '';
    }
    if (logEntry.event_type === 'task_end') {
      updates.Study_T3_End_Timestamp = logEntry.timestamp;
    }
  }

  return updates;
};

// ── Watch child-process management ───────────────────────────────────────
let watchProcess = null;
let watchUserKey = null;
let watchLastStatus = { connected: false, calibrating: false, monitoring: false, baseline_complete: false };

const readWatchDataFile = () => {
  try {
    if (!fsSync.existsSync(WATCH_DATA_FILE)) return null;
    return JSON.parse(fsSync.readFileSync(WATCH_DATA_FILE, 'utf8'));
  } catch { return null; }
};

const readBaselineFile = () => {
  try {
    if (!fsSync.existsSync(WATCH_BASELINE_FILE)) return null;
    return JSON.parse(fsSync.readFileSync(WATCH_BASELINE_FILE, 'utf8'));
  } catch { return null; }
};

const updateWatchDatabaseRow = async (key, watchData) => {
  if (key === undefined || key === null) return;
  try {
    const entries = watchData?.entries ?? [];
    const baseline = entries.find((e) => e.watch_data?.is_baseline);
    const readings = entries.filter((e) => !e.watch_data?.is_baseline);

    const stressScores = readings.map((e) => e.watch_data?.stress_score ?? 0);
    const stressWindows = readings.filter(
      (e) => e.watch_data?.stress_level === 'Mild' || e.watch_data?.stress_level === 'High'
    );
    const stressElevated = readings.some((e) => e.watch_data?.stress_elevated === true);

    await updateDatabaseRowByKey(key, {
      Study_Watch_Connected: 'True',
      Study_Baseline_HR: String(baseline?.watch_data?.baseline_metrics?.hr ?? ''),
      Study_Baseline_SDNN: String(baseline?.watch_data?.baseline_metrics?.sdnn ?? ''),
      Study_Baseline_RMSSD: String(baseline?.watch_data?.baseline_metrics?.rmssd ?? ''),
      Study_Baseline_pNN50: String(baseline?.watch_data?.baseline_metrics?.pnn50 ?? ''),
      Study_Watch_Readings_Count: String(readings.length),
      Study_Max_Stress_Score: String(stressScores.length > 0 ? Math.max(...stressScores).toFixed(4) : ''),
      Study_Stress_Windows_Count: String(stressWindows.length),
      Study_Stress_Elevated_Detected: stressElevated ? 'True' : 'False',
    });
  } catch (err) {
    console.error('[Watch] Error updating database row:', err);
  }
};

const spawnWatchProcess = (userKey) => {
  if (watchProcess) {
    console.log('[Watch] Process already running, killing first...');
    try { watchProcess.kill(); } catch {}
    watchProcess = null;
  }

  watchUserKey = userKey;
  watchLastStatus = { connected: false, calibrating: false, monitoring: false, baseline_complete: false };

  const args = [
    WATCH_SCRIPT,
    '--output-dir', WATCH_DIR,
    '--auto-calibrate',
  ];

  console.log(`[Watch] Spawning: python ${args.join(' ')}`);
  watchProcess = spawn('python', args, {
    cwd: process.cwd(),
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  watchProcess.stdout.on('data', (data) => {
    const lines = data.toString().split('\n').filter(Boolean);
    for (const line of lines) {
      if (line.startsWith('[STATUS]')) {
        try {
          const status = JSON.parse(line.slice(9));
          console.log('[Watch] Status:', status.type, status.data ?? '');

          if (status.type === 'connected') watchLastStatus.connected = true;
          if (status.type === 'calibrating') watchLastStatus.calibrating = true;
          if (status.type === 'baseline_complete') {
            watchLastStatus.calibrating = false;
            watchLastStatus.baseline_complete = true;
          }
          if (status.type === 'monitoring_started') watchLastStatus.monitoring = true;
          if (status.type === 'stopped') {
            watchLastStatus.monitoring = false;
          }
          if (status.type === 'window_processed' && watchUserKey != null) {
            // Log each window as an event
            appendEventLog({
              timestamp: new Date().toISOString(),
              user_key: watchUserKey,
              task_id: 'WATCH',
              event_type: 'watch_window',
              watch_stress_level: status.data?.stress_level,
              watch_stress_score: status.data?.stress_score,
              watch_stress_elevated: status.data?.stress_elevated,
              watch_hr: status.data?.hr,
              watch_sequence: status.data?.sequence,
            }).catch(() => {});
            // Update aggregated row
            const wd = readWatchDataFile();
            if (wd) updateWatchDatabaseRow(watchUserKey, wd).catch(() => {});
          }
        } catch {}
      } else {
        console.log('[Watch stdout]', line);
      }
    }
  });

  watchProcess.stderr.on('data', (data) => {
    console.error('[Watch stderr]', data.toString().trim());
  });

  watchProcess.on('close', (code) => {
    console.log(`[Watch] Process exited with code ${code}`);
    watchLastStatus.monitoring = false;
    watchProcess = null;
  });

  return true;
};

const killWatchProcess = () => {
  if (!watchProcess) return false;
  try {
    watchProcess.kill();
  } catch {}
  watchProcess = null;
  watchLastStatus.monitoring = false;
  return true;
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

    const loadScores = readings.map((e) => e.eye_data?.cognitive_load_score ?? 0);
    const loadWindows = readings.filter(
      (e) => e.eye_data?.cognitive_load_level === 'Moderate' || e.eye_data?.cognitive_load_level === 'High'
    );
    const elevated = readings.some((e) => e.eye_data?.cognitive_load_elevated === true);

    await updateDatabaseRowByKey(key, {
      Study_Eye_Connected: 'True',
      Study_Eye_Baseline_Pupil: String(baseline?.eye_data?.baseline_metrics?.pupil_avg_mm ?? ''),
      Study_Eye_Readings_Count: String(readings.length),
      Study_Max_Cognitive_Load: String(loadScores.length > 0 ? Math.max(...loadScores).toFixed(4) : ''),
      Study_Cognitive_Load_Windows: String(loadWindows.length),
      Study_Eye_Elevated_Detected: elevated ? 'True' : 'False',
    });
  } catch (err) {
    console.error('[Eye] Error updating database row:', err);
  }
};

const spawnEyeProcess = (userKey) => {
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
  eyeProcess = spawn('python', args, {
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
    '/api/watch/start',
    '/api/watch/status',
    '/api/watch/stop',
    '/api/watch/reset-baseline',
    '/api/eye/start',
    '/api/eye/status',
    '/api/eye/stop',
    '/api/eye/reset-baseline',
    '/api/eye/update-aoi',
  ]);

  if (!isPost || !supportedRoutes.has(req.url)) {
    next();
    return;
  }

  try {
    await fs.mkdir(DB_DIR, { recursive: true });
    await ensureFileWithHeader(USER_CSV_PATH, USER_HEADERS.join(','));
    await ensureFileWithHeader(DATABASE_CSV_PATH, '');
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

      const interventionLevel = Number.parseInt(row.InterventionLevelNeeded || row.Study_Intervention_Level || '1', 10) || 1;
      sendJson(res, 200, {
        success: true,
        key,
        participantId: row.Study_Participant_ID || '',
        interventionLevel,
        conditionLabel: row.Study_Condition_Label || getConditionLabel(interventionLevel),
      });
      return;
    }

    if (req.url === '/api/login') {
      const { key, password } = await parseRequestBody(req);
      if (key === undefined || key === null || !password) {
        sendJson(res, 400, { error: 'Missing required fields: key, password' });
        return;
      }

      const usersCsv = await fs.readFile(USER_CSV_PATH, 'utf8');
      const userLines = usersCsv.split(/\r?\n/).filter((line) => line.length > 0);
      if (userLines.length <= 1) {
        sendJson(res, 401, { error: 'Invalid user key or password' });
        return;
      }

      const userHeader = parseCsvLine(userLines[0]);
      const userRows = userLines.slice(1).map((line) => parseCsvLine(line));
      const matchedRow = userRows.find((row) => {
        const rowKey = row[userHeader.indexOf('Key')];
        const rowPassword = row[userHeader.indexOf('Password')];
        return String(rowKey) === String(key) && String(rowPassword) === String(password);
      });

      if (!matchedRow) {
        sendJson(res, 401, { error: 'Invalid user key or password' });
        return;
      }

      const userRecord = Object.fromEntries(
        userHeader.map((field, index) => [field, matchedRow[index] ?? ''])
      );
      const dbRow = await getDatabaseRowByKey(key);
      const interventionLevel = Number.parseInt(
        dbRow?.InterventionLevelNeeded || dbRow?.Study_Intervention_Level || '1',
        10
      ) || 1;

      sendJson(res, 200, {
        success: true,
        user: {
          id: `user-${key}`,
          key: Number(key),
          email: `user${key}@techbuy.local`,
          name: `User ${key}`,
          role: userRecord.Role || 'Customer',
          age: userRecord.Age || '',
          gender: userRecord.Gender || '',
          participantId: dbRow?.Study_Participant_ID || '',
          interventionLevel,
          isMember: String(userRecord.isMember || 'True') === 'True',
          joinedDate: new Date().toISOString(),
        },
      });
      return;
    }

    if (req.url === '/api/log-event') {
      const payload = await parseRequestBody(req);
      await appendEventLog(payload);

      if (payload?.user_key !== undefined && payload?.user_key !== null) {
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
        Study_T2_Extra_Product_Added: 'True',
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
        sendJson(res, 404, { error: `User "${key}" not found in database.csv` });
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

      const usersCsv = await fs.readFile(USER_CSV_PATH, 'utf8');
      const userLines = usersCsv.split(/\r?\n/).filter((line) => line.length > 0);
      const userHeader = parseCsvLine(userLines[0]);
      const userRows = userLines.slice(1).map((line) => parseCsvLine(line));
      const userKeyIdx = userHeader.indexOf('Key');
      const userIsMemberIdx = userHeader.indexOf('isMember');
      const nextUserRows = userRows.map((row) => {
        if (String(row[userKeyIdx]) === String(key)) {
          row[userIsMemberIdx] = memberValue;
        }
        return row;
      });
      await writeCsvRows(USER_CSV_PATH, userHeader, nextUserRows);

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

      const userCsvContent = await fs.readFile(USER_CSV_PATH, 'utf8');
      const existingKeys = parseNumericKeys(userCsvContent);
      const nextKey = existingKeys.length === 0 ? 0 : Math.max(...existingKeys) + 1;
      const interventionLevel = assignInterventionLevel(nextKey);

      const userRecord = {
        Key: nextKey,
        Password: payload.Password,
        Age: Number(payload.Age),
        Gender: payload.Gender,
        Role: payload.Role,
        'PPG Base': Number(payload['PPG Base']),
        'Pupil Baseline': Number(payload['Pupil Baseline']),
        isMember: 'True',
        participantId: payload.participantId ?? '',
        interventionLevel,
      };

      const userRow = USER_HEADERS.map((header) => csvEscape(userRecord[header])).join(',');
      await fs.appendFile(USER_CSV_PATH, `${userRow}\n`, 'utf8');

      const { headers, rows } = await readDatabase();
      const dbRow = buildDbRowFromUserRecord(headers, userRecord);
      await writeCsvRows(DATABASE_CSV_PATH, headers, [...rows, dbRow]);

      await syncUsersToDatabase();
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
    // ── Watch API routes ──────────────────────────────────────────────────
    if (req.url === '/api/watch/start') {
      const { key } = await parseRequestBody(req);
      spawnWatchProcess(key ?? null);
      sendJson(res, 200, { success: true, message: 'Watch process started' });
      return;
    }

    if (req.url === '/api/watch/status') {
      const watchData = readWatchDataFile();
      const baseline = readBaselineFile();
      const entries = watchData?.entries ?? [];
      const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null;

      sendJson(res, 200, {
        success: true,
        running: watchProcess !== null,
        ...watchLastStatus,
        baseline_metrics: baseline?.baseline_metrics ?? null,
        latest_entry: latestEntry,
        readings_count: entries.filter((e) => !e.watch_data?.is_baseline).length,
      });
      return;
    }

    if (req.url === '/api/watch/stop') {
      // Persist final watch data to database before stopping
      if (watchUserKey != null) {
        const wd = readWatchDataFile();
        if (wd) await updateWatchDatabaseRow(watchUserKey, wd);
      }
      const killed = killWatchProcess();
      sendJson(res, 200, { success: true, was_running: killed });
      return;
    }

    if (req.url === '/api/watch/reset-baseline') {
      try {
        await fs.unlink(WATCH_BASELINE_FILE);
      } catch {}
      sendJson(res, 200, { success: true, message: 'Baseline reset' });
      return;
    }

    // ── Eye tracker API routes ─────────────────────────────────────────────
    if (req.url === '/api/eye/start') {
      const { key } = await parseRequestBody(req);
      spawnEyeProcess(key ?? null);
      sendJson(res, 200, { success: true, message: 'Eye tracker process started' });
      return;
    }

    if (req.url === '/api/eye/status') {
      const eyeData = readEyeDataFile();
      const baseline = readEyeBaselineFile();
      const entries = eyeData?.entries ?? [];
      const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null;

      sendJson(res, 200, {
        success: true,
        running: eyeProcess !== null,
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
});

