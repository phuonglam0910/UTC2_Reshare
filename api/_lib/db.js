'use strict';

const crypto = require('node:crypto');
const { createClient } = require('@libsql/client');

let client = null;
let initPromise = null;

function getClient() {
  if (client) return client;
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;

  if (!url || !authToken) {
    const error = new Error('Missing Turso database configuration.');
    error.code = 'DATABASE_NOT_CONFIGURED';
    throw error;
  }

  client = createClient({
    url,
    authToken
  });
  return client;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, storedHash) {
  if (!salt || !storedHash) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function userResponse(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    studentId: row.student_id,
    status: row.status,
    createdAt: row.created_at
  };
}

async function seedUser(db, email, password, fullName, role, studentId) {
  const existing = await db.execute({
    sql: 'SELECT id FROM users WHERE email = ? LIMIT 1',
    args: [email]
  });
  if (existing.rows.length > 0) return;

  const credentials = hashPassword(password);
  const id = role === 'admin' ? 'admin' : 'seed_' + crypto.randomUUID();
  await db.execute({
    sql: `
      INSERT OR IGNORE INTO users (id, full_name, email, role, student_id, status, password_hash, password_salt, created_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)
    `,
    args: [
      id,
      fullName,
      email,
      role,
      studentId,
      credentials.hash,
      credentials.salt,
      new Date().toISOString()
    ]
  });
}

async function ensureDbReady() {
  const db = getClient();
  if (!initPromise) {
    initPromise = (async () => {
      await db.execute(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          role TEXT NOT NULL CHECK(role IN ('student', 'guest', 'admin')),
          student_id TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL CHECK(status IN ('active', 'locked')) DEFAULT 'active',
          password_hash TEXT NOT NULL,
          password_salt TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);

      await seedUser(db, 'admin@st.utc2.edu.vn', 'admin123**', 'Quản trị viên', 'admin', 'AD001');
      await seedUser(db, 'nguyenvanan@gmail.com', 'utc2@123', 'Nguyễn Văn An', 'student', '6251071025');
      await seedUser(db, 'tranvanbinh@gmail.com', 'utc2@12345', 'Trần Văn Bình', 'student', '6251071089');
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }

  await initPromise;
  return db;
}

module.exports = {
  ensureDbReady,
  hashPassword,
  verifyPassword,
  userResponse
};
