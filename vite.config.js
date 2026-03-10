import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs/promises';
import path from 'node:path';

const DB_DIR = path.resolve(process.cwd(), 'database');
const USER_CSV_PATH = path.join(DB_DIR, 'users.csv');
const DATABASE_CSV_PATH = path.join(DB_DIR, 'database.csv');
const USER_SCHEMA_PATH = path.join(DB_DIR, 'User.json');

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

const buildDbRowFromUserRecord = (dbHeaders, userRecord) => {
  const dbRow = new Array(dbHeaders.length).fill('');
  USER_HEADERS.forEach((field) => {
    const dbColumn = DB_USER_COLUMN_MAP[field];
    const index = dbHeaders.indexOf(dbColumn);
    if (index !== -1) {
      dbRow[index] = csvEscape(userRecord[field]);
    }
  });
  return dbRow;
};

const ensureDatabaseCsvHasHeader = async () => {
  let databaseCsvContent = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
  if (!databaseCsvContent.trim()) {
    const schemaRaw = await fs.readFile(USER_SCHEMA_PATH, 'utf8');
    const schema = JSON.parse(schemaRaw);
    const dbHeaders = [
      ...Object.keys(schema).map((field) => `User_${field}`),
    ];
    databaseCsvContent = `${dbHeaders.join(',')}\n`;
    await fs.writeFile(DATABASE_CSV_PATH, databaseCsvContent, 'utf8');
  }
  const dbLines = databaseCsvContent.split(/\r?\n/).filter((line) => line.length > 0);
  const dbHeaders = parseCsvLine(dbLines[0]);
  return { databaseCsvContent, dbHeaders };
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

  const { databaseCsvContent, dbHeaders } = await ensureDatabaseCsvHasHeader();
  const dbLines = databaseCsvContent.split(/\r?\n/).filter((line) => line.length > 0);
  const keyIndex = dbHeaders.indexOf('User_Key');
  const existingKeys = new Set(
    dbLines
      .slice(1)
      .map((line) => parseCsvLine(line)[keyIndex] ?? '')
      .filter((key) => key !== '')
  );

  const missingRows = userRecords
    .filter((record) => !existingKeys.has(String(record.Key ?? '')))
    .map((record) => {
      const normalizedUser = {
        Key: Number.parseInt(record.Key, 10),
        Password: record.Password ?? '',
        Age: Number(record.Age),
        Gender: record.Gender ?? '',
        Role: record.Role ?? '',
        'PPG Base': Number(record['PPG Base']),
        'Pupil Baseline': Number(record['Pupil Baseline']),
      };
      return buildDbRowFromUserRecord(dbHeaders, normalizedUser).join(',');
    });

  if (missingRows.length > 0) {
    await fs.appendFile(DATABASE_CSV_PATH, `${missingRows.join('\n')}\n`, 'utf8');
  }

  return { appended: missingRows.length };
};

const createUserApiPlugin = () => ({
  name: 'create-user-api',
  configureServer(server) {
    const handler = async (req, res, next) => {
      // ── /api/update-extra-product  ──────────────────────────────────────
      if (req.method === 'POST' && req.url === '/api/update-extra-product') {
        try {
          const { key } = await parseRequestBody(req);
          if (key === undefined || key === null) {
            sendJson(res, 400, { error: 'Missing required field: key' });
            return;
          }
          const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
          const dbLines = dbCsv.split(/\r?\n/);
          const dbHeader = parseCsvLine(dbLines[0]);
          const dbKeyIdx = dbHeader.indexOf('User_Key');
          const dbExtraIdx = dbHeader.indexOf('ExtraProductAdded');
          if (dbExtraIdx === -1) {
            sendJson(res, 500, { error: 'ExtraProductAdded column not found in database.csv' });
            return;
          }
          const updatedDbLines = dbLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[dbKeyIdx]) === String(key)) {
              cols[dbExtraIdx] = 'True';
              return cols.map(csvEscape).join(',');
            }
            return line;
          });
          await fs.writeFile(DATABASE_CSV_PATH, updatedDbLines.join('\n'), 'utf8');
          sendJson(res, 200, { success: true, key, ExtraProductAdded: 'True' });
          return;
        } catch (error) {
          sendJson(res, 500, { error: error.message || 'Failed to update extra product flag' });
          return;
        }
      }
      // ────────────────────────────────────────────────────────────────────

      // ── /api/update-db-field  ────────────────────────────────────────────
      if (req.method === 'POST' && req.url === '/api/update-db-field') {
        try {
          const { key, column, value } = await parseRequestBody(req);
          if (key === undefined || key === null || !column) {
            sendJson(res, 400, { error: 'Missing required fields: key, column' });
            return;
          }
          const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
          const dbLines = dbCsv.split(/\r?\n/);
          const dbHeader = parseCsvLine(dbLines[0]);
          const dbKeyIdx = dbHeader.indexOf('User_Key');
          const colIdx = dbHeader.indexOf(column);
          if (colIdx === -1) {
            sendJson(res, 400, { error: `Column "${column}" not found in database.csv` });
            return;
          }
          const updatedDbLines = dbLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[dbKeyIdx]) === String(key)) {
              while (cols.length <= colIdx) cols.push('');
              cols[colIdx] = csvEscape(String(value ?? ''));
              return cols.join(',');
            }
            return line;
          });
          await fs.writeFile(DATABASE_CSV_PATH, updatedDbLines.join('\n'), 'utf8');
          sendJson(res, 200, { success: true, key, column, value });
          return;
        } catch (error) {
          sendJson(res, 500, { error: error.message || 'Failed to update field' });
          return;
        }
      }
      // ────────────────────────────────────────────────────────────────────

      // ── /api/update-membership  ──────────────────────────────────────────
      if (req.method === 'POST' && req.url === '/api/update-membership') {
        try {
          const { key, isMember } = await parseRequestBody(req);
          if (key === undefined || key === null || isMember === undefined) {
            sendJson(res, 400, { error: 'Missing required fields: key, isMember' });
            return;
          }
          const memberValue = isMember ? 'True' : 'False';

          // Update users.csv
          const usersCsv = await fs.readFile(USER_CSV_PATH, 'utf8');
          const userLines = usersCsv.split(/\r?\n/);
          const userHeader = parseCsvLine(userLines[0]);
          const userKeyIdx = userHeader.indexOf('Key');
          const userIsMemberIdx = userHeader.indexOf('isMember');
          const updatedUserLines = userLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[userKeyIdx]) === String(key)) {
              cols[userIsMemberIdx] = memberValue;
              return cols.map(csvEscape).join(',');
            }
            return line;
          });
          await fs.writeFile(USER_CSV_PATH, updatedUserLines.join('\n'), 'utf8');

          // Update database.csv
          const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
          const dbLines = dbCsv.split(/\r?\n/);
          const dbHeader = parseCsvLine(dbLines[0]);
          const dbKeyIdx = dbHeader.indexOf('User_Key');
          const dbIsMemberIdx = dbHeader.indexOf('User_isMember');
          const updatedDbLines = dbLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[dbKeyIdx]) === String(key)) {
              cols[dbIsMemberIdx] = memberValue;
              return cols.map(csvEscape).join(',');
            }
            return line;
          });
          await fs.writeFile(DATABASE_CSV_PATH, updatedDbLines.join('\n'), 'utf8');

          sendJson(res, 200, { success: true, key, isMember: memberValue });
          return;
        } catch (error) {
          sendJson(res, 500, { error: error.message || 'Failed to update membership' });
          return;
        }
      }
      // ────────────────────────────────────────────────────────────────────

      if (req.method !== 'POST' || req.url !== '/api/create-user') {
        if (req.method === 'POST' && req.url === '/api/sync-users') {
          try {
            await fs.mkdir(DB_DIR, { recursive: true });
            const result = await syncUsersToDatabase();
            sendJson(res, 200, { success: true, appended: result.appended });
            return;
          } catch (error) {
            sendJson(res, 500, { error: error.message || 'Failed to sync users' });
            return;
          }
        }
        next();
        return;
      }

      try {
        await fs.mkdir(DB_DIR, { recursive: true });
        await ensureFileWithHeader(USER_CSV_PATH, USER_HEADERS.join(','));
        await ensureFileWithHeader(DATABASE_CSV_PATH, '');

        const payload = await parseRequestBody(req);
        const missingField = USER_INPUT_FIELDS.find((field) => payload[field] === undefined || payload[field] === null || payload[field] === '');
        if (missingField) {
          sendJson(res, 400, { error: `Missing required field: ${missingField}` });
          return;
        }

        const userCsvContent = await fs.readFile(USER_CSV_PATH, 'utf8');
        const existingKeys = parseNumericKeys(userCsvContent);
        const nextKey = existingKeys.length === 0 ? 0 : Math.max(...existingKeys) + 1;

        const userRecord = {
          Key: nextKey,
          Password: payload.Password,
          Age: Number(payload.Age),
          Gender: payload.Gender,
          Role: payload.Role,
          'PPG Base': Number(payload['PPG Base']),
          'Pupil Baseline': Number(payload['Pupil Baseline']),
          isMember: 'True',
        };

        const userRow = USER_HEADERS.map((header) => csvEscape(userRecord[header])).join(',');
        await fs.appendFile(USER_CSV_PATH, `${userRow}\n`, 'utf8');

        const { dbHeaders } = await ensureDatabaseCsvHasHeader();
        const dbRow = buildDbRowFromUserRecord(dbHeaders, userRecord);
        await fs.appendFile(DATABASE_CSV_PATH, `${dbRow.join(',')}\n`, 'utf8');

        // Keep database.csv aligned with users.csv even if users.csv was edited manually.
        await syncUsersToDatabase();
        sendJson(res, 200, { success: true, key: nextKey, isMember: true });
      } catch (error) {
        sendJson(res, 500, { error: error.message || 'Failed to create user' });
      }
    };

    server.middlewares.use(handler);
  },
  configurePreviewServer(server) {
    const handler = async (req, res, next) => {
      if (req.method !== 'POST' || (req.url !== '/api/create-user' && req.url !== '/api/sync-users' && req.url !== '/api/update-membership' && req.url !== '/api/update-extra-product' && req.url !== '/api/update-db-field')) {
        next();
        return;
      }
      if (req.url === '/api/update-extra-product') {
        try {
          const { key } = await parseRequestBody(req);
          if (key === undefined || key === null) { sendJson(res, 400, { error: 'Missing required field: key' }); return; }
          const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
          const dbLines = dbCsv.split(/\r?\n/);
          const dbHeader = parseCsvLine(dbLines[0]);
          const dbKeyIdx = dbHeader.indexOf('User_Key');
          const dbExtraIdx = dbHeader.indexOf('ExtraProductAdded');
          if (dbExtraIdx === -1) { sendJson(res, 500, { error: 'ExtraProductAdded column not found' }); return; }
          const updatedDbLines = dbLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[dbKeyIdx]) === String(key)) { cols[dbExtraIdx] = 'True'; return cols.map(csvEscape).join(','); }
            return line;
          });
          await fs.writeFile(DATABASE_CSV_PATH, updatedDbLines.join('\n'), 'utf8');
          sendJson(res, 200, { success: true, key, ExtraProductAdded: 'True' });
          return;
        } catch (error) { sendJson(res, 500, { error: error.message || 'Failed' }); return; }
      }
      if (req.url === '/api/update-db-field') {
        try {
          const { key, column, value } = await parseRequestBody(req);
          if (key === undefined || key === null || !column) {
            sendJson(res, 400, { error: 'Missing required fields: key, column' });
            return;
          }
          const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
          const dbLines = dbCsv.split(/\r?\n/);
          const dbHeader = parseCsvLine(dbLines[0]);
          const dbKeyIdx = dbHeader.indexOf('User_Key');
          const colIdx = dbHeader.indexOf(column);
          if (colIdx === -1) { sendJson(res, 400, { error: `Column "${column}" not found in database.csv` }); return; }
          const updatedDbLines = dbLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[dbKeyIdx]) === String(key)) {
              while (cols.length <= colIdx) cols.push('');
              cols[colIdx] = csvEscape(String(value ?? ''));
              return cols.join(',');
            }
            return line;
          });
          await fs.writeFile(DATABASE_CSV_PATH, updatedDbLines.join('\n'), 'utf8');
          sendJson(res, 200, { success: true, key, column, value });
          return;
        } catch (error) { sendJson(res, 500, { error: error.message || 'Failed to update field' }); return; }
      }
      if (req.url === '/api/update-membership') {
        try {
          const { key, isMember } = await parseRequestBody(req);
          if (key === undefined || key === null || isMember === undefined) {
            sendJson(res, 400, { error: 'Missing required fields: key, isMember' });
            return;
          }
          const memberValue = isMember ? 'True' : 'False';
          const usersCsv = await fs.readFile(USER_CSV_PATH, 'utf8');
          const userLines = usersCsv.split(/\r?\n/);
          const userHeader = parseCsvLine(userLines[0]);
          const userKeyIdx = userHeader.indexOf('Key');
          const userIsMemberIdx = userHeader.indexOf('isMember');
          const updatedUserLines = userLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[userKeyIdx]) === String(key)) { cols[userIsMemberIdx] = memberValue; return cols.map(csvEscape).join(','); }
            return line;
          });
          await fs.writeFile(USER_CSV_PATH, updatedUserLines.join('\n'), 'utf8');
          const dbCsv = await fs.readFile(DATABASE_CSV_PATH, 'utf8');
          const dbLines = dbCsv.split(/\r?\n/);
          const dbHeader = parseCsvLine(dbLines[0]);
          const dbKeyIdx = dbHeader.indexOf('User_Key');
          const dbIsMemberIdx = dbHeader.indexOf('User_isMember');
          const updatedDbLines = dbLines.map((line, i) => {
            if (i === 0 || !line.trim()) return line;
            const cols = parseCsvLine(line);
            if (String(cols[dbKeyIdx]) === String(key)) { cols[dbIsMemberIdx] = memberValue; return cols.map(csvEscape).join(','); }
            return line;
          });
          await fs.writeFile(DATABASE_CSV_PATH, updatedDbLines.join('\n'), 'utf8');
          sendJson(res, 200, { success: true, key, isMember: memberValue });
          return;
        } catch (error) {
          sendJson(res, 500, { error: error.message || 'Failed to update membership' });
          return;
        }
      }
      // Reuse dev middleware behavior while running vite preview.
      if (req.url === '/api/sync-users') {
        try {
          await fs.mkdir(DB_DIR, { recursive: true });
          const result = await syncUsersToDatabase();
          sendJson(res, 200, { success: true, appended: result.appended });
          return;
        } catch (error) {
          sendJson(res, 500, { error: error.message || 'Failed to sync users' });
          return;
        }
      }
      try {
        await fs.mkdir(DB_DIR, { recursive: true });
        await ensureFileWithHeader(USER_CSV_PATH, USER_HEADERS.join(','));
        await ensureFileWithHeader(DATABASE_CSV_PATH, '');

        const payload = await parseRequestBody(req);
        const missingField = USER_INPUT_FIELDS.find((field) => payload[field] === undefined || payload[field] === null || payload[field] === '');
        if (missingField) {
          sendJson(res, 400, { error: `Missing required field: ${missingField}` });
          return;
        }

        const userCsvContent = await fs.readFile(USER_CSV_PATH, 'utf8');
        const existingKeys = parseNumericKeys(userCsvContent);
        const nextKey = existingKeys.length === 0 ? 0 : Math.max(...existingKeys) + 1;

        const userRecord = {
          Key: nextKey,
          Password: payload.Password,
          Age: Number(payload.Age),
          Gender: payload.Gender,
          Role: payload.Role,
          'PPG Base': Number(payload['PPG Base']),
          'Pupil Baseline': Number(payload['Pupil Baseline']),
          isMember: 'True',
        };
        const userRow = USER_HEADERS.map((header) => csvEscape(userRecord[header])).join(',');
        await fs.appendFile(USER_CSV_PATH, `${userRow}\n`, 'utf8');
        const { dbHeaders } = await ensureDatabaseCsvHasHeader();
        const dbRow = buildDbRowFromUserRecord(dbHeaders, userRecord);
        await fs.appendFile(DATABASE_CSV_PATH, `${dbRow.join(',')}\n`, 'utf8');
        await syncUsersToDatabase();
        sendJson(res, 200, { success: true, key: nextKey, isMember: true });
      } catch (error) {
        sendJson(res, 500, { error: error.message || 'Failed to create user' });
      }
    };
    server.middlewares.use(handler);
  },
});

export default defineConfig({
  plugins: [react(), createUserApiPlugin()],
});

