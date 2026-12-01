'use strict';

const { ensureDbReady, verifyPassword, userResponse } = require('../_lib/db');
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

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  try {
    const db = await ensureDbReady();
    const result = await db.execute({
      sql: 'SELECT * FROM users WHERE email = ? LIMIT 1',
      args: [email]
    });
    const row = result.rows[0];

    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      sendJson(res, 401, { message: 'Email hoặc mật khẩu không chính xác.' });
      return;
    }
    if (row.status === 'locked') {
      sendJson(res, 423, { message: 'Tài khoản này đã bị khóa.' });
      return;
    }

    sendJson(res, 200, { user: userResponse(row) });
  } catch (error) {
    if (error.code === 'DATABASE_NOT_CONFIGURED') {
      sendJson(res, 503, {
        message: 'Máy chủ chưa cấu hình cơ sở dữ liệu. Hãy thêm TURSO_DATABASE_URL và TURSO_AUTH_TOKEN trong Vercel rồi deploy lại.'
      });
      return;
    }
    console.error('[API login]', error);
    sendJson(res, 500, { message: 'Không thể xử lý yêu cầu.' });
  }
};
