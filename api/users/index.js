'use strict';

const { ensureDbReady, userResponse } = require('../_lib/db');
const { sendJson } = require('../_lib/http');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { message: 'Phương thức không được hỗ trợ.' });
    return;
  }

  try {
    const db = await ensureDbReady();
    const result = await db.execute('SELECT * FROM users ORDER BY created_at DESC');
    sendJson(res, 200, { users: result.rows.map(userResponse) });
  } catch (error) {
    console.error('[API users]', error);
    sendJson(res, 500, { message: 'Không thể xử lý yêu cầu.' });
  }
};
