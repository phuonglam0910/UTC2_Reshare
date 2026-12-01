'use strict';

const crypto = require('node:crypto');
const { ensureDbReady, hashPassword, userResponse } = require('../_lib/db');
const { sendJson, readJson } = require('../_lib/http');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { message: 'Phương thức không được hỗ trợ.' });
    return;
  }

  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    sendJson(res, 400, { message: error.message });
    return;
  }

  const fullName = String(body.fullName || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const role = body.role === 'guest' ? 'guest' : 'student';
  const studentId = String(body.studentId || '').trim();
  const password = String(body.password || '');

  if (fullName.length < 2) {
    sendJson(res, 400, { message: 'Họ và tên tối thiểu 2 ký tự.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    sendJson(res, 400, { message: 'Email không đúng định dạng.' });
    return;
  }
  if (password.length < 8) {
    sendJson(res, 400, { message: 'Mật khẩu phải có tối thiểu 8 ký tự.' });
    return;
  }

  try {
    const db = await ensureDbReady();
    const existing = await db.execute({
      sql: 'SELECT id FROM users WHERE email = ? LIMIT 1',
      args: [email]
    });
    if (existing.rows.length > 0) {
      sendJson(res, 409, { message: 'Email này đã được sử dụng.' });
      return;
    }

    const credentials = hashPassword(password);
    const id = 'user_' + crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await db.execute({
      sql: `
        INSERT INTO users (id, full_name, email, role, student_id, status, password_hash, password_salt, created_at)
        VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?)
      `,
      args: [id, fullName, email, role, studentId, credentials.hash, credentials.salt, createdAt]
    });

    const created = await db.execute({
      sql: 'SELECT * FROM users WHERE id = ? LIMIT 1',
      args: [id]
    });
    sendJson(res, 201, { user: userResponse(created.rows[0]) });
  } catch (error) {
    if (error.code === 'DATABASE_NOT_CONFIGURED') {
      sendJson(res, 503, {
        message: 'Máy chủ chưa cấu hình cơ sở dữ liệu. Hãy thêm TURSO_DATABASE_URL và TURSO_AUTH_TOKEN trong Vercel rồi deploy lại.'
      });
      return;
    }
    console.error('[API register]', error);
    sendJson(res, 500, { message: 'Không thể xử lý yêu cầu.' });
  }
};
