'use strict';

const { ensureDbReady, userResponse } = require('../../_lib/db');
const { sendJson, readJson, getRouteParam } = require('../../_lib/http');

module.exports = async function handler(req, res) {
  if (req.method !== 'PATCH') {
    sendJson(res, 405, { message: 'Phương thức không được hỗ trợ.' });
    return;
  }

  const id = getRouteParam(req, 'id');
  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    sendJson(res, 400, { message: error.message });
    return;
  }

  if (!['active', 'locked'].includes(body.status)) {
    sendJson(res, 400, { message: 'Trạng thái không hợp lệ.' });
    return;
  }

  try {
    const db = await ensureDbReady();
    const result = await db.execute({
      sql: 'UPDATE users SET status = ? WHERE id = ?',
      args: [body.status, id]
    });

    if (result.rowsAffected === 0) {
      sendJson(res, 404, { message: 'Không tìm thấy tài khoản.' });
      return;
    }

    const updated = await db.execute({
      sql: 'SELECT * FROM users WHERE id = ? LIMIT 1',
      args: [id]
    });
    sendJson(res, 200, { user: userResponse(updated.rows[0]) });
  } catch (error) {
    console.error('[API user status]', error);
    sendJson(res, 500, { message: 'Không thể xử lý yêu cầu.' });
  }
};
