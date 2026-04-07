import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import path from 'node:path';

const DB_DIR = path.resolve(process.cwd(), 'database');
const USER_CSV_PATH = path.join(DB_DIR, 'users.csv');
const DATABASE_CSV_PATH = path.join(DB_DIR, 'database.csv');
const USER_SCHEMA_PATH = path.join(DB_DIR, 'User.json');
const EVENT_LOG_PATH = path.join(DB_DIR, 'event_logs.jsonl');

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
  return String(level ?? 1);
};

const assignInterventionLevel = (key) => (Number(key) % 3) + 1;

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

const createApiHandler = () => async (req, res, next) => {
  const isPost = req.method === 'POST';
  const supportedRoutes = new Set([
    '/api/create-user',
    '/api/sync-users',
    '/api/update-membership',
    '/api/update-extra-product',
    '/api/update-db-field',
    '/api/log-event',
    '/api/get-study-config',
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

