'use strict';

const { ensureDbReady } = require('../_lib/db');
const { sendJson, getRouteParam } = require('../_lib/http');

module.exports = async function handler(req, res) {
  if (req.method !== 'DELETE') {
    sendJson(res, 405, { message: 'Phương thức không được hỗ trợ.' });
    return;
  }

  const id = getRouteParam(req, 'id');
  if (id === 'admin') {
    sendJson(res, 403, { message: 'Không thể xóa tài khoản quản trị mặc định.' });
    return;
  }

  try {
    const db = await ensureDbReady();
    const result = await db.execute({
      sql: 'DELETE FROM users WHERE id = ?',
      args: [id]
    });

    if (result.rowsAffected === 0) {
      sendJson(res, 404, { message: 'Không tìm thấy tài khoản.' });
      return;
    }

    sendJson(res, 200, { deleted: true, id });
  } catch (error) {
    console.error('[API delete user]', error);
    sendJson(res, 500, { message: 'Không thể xử lý yêu cầu.' });
  }
};
