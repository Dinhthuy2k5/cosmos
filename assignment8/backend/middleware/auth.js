const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { fail, isObjectId } = require('../utils/http');

async function authenticate(req, res, next) {
  const authorization = req.get('Authorization') || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return fail(
      res,
      401,
      'UNAUTHENTICATED',
      'Thiếu access token. Gửi header Authorization: Bearer <token>.',
    );
  }

  let payload;
  try {
    payload = jwt.verify(match[1], process.env.JWT_SECRET);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return fail(res, 401, 'TOKEN_EXPIRED', 'Access token đã hết hạn. Vui lòng đăng nhập lại.');
    }
    return fail(res, 401, 'INVALID_TOKEN', 'Access token không hợp lệ.');
  }

  if (!payload || typeof payload !== 'object' || !isObjectId(payload.sub)) {
    return fail(res, 401, 'INVALID_TOKEN', 'Access token không hợp lệ.');
  }

  const user = await User.findById(payload.sub).populate('roles');
  if (!user || user.status === 'deleted') {
    return fail(res, 401, 'INVALID_TOKEN', 'Phiên đăng nhập không còn hiệu lực.');
  }
  if (user.status === 'locked') {
    return fail(res, 403, 'ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
  }

  req.user = user;
  // Quyền luôn được đọc lại từ role trong DB ở mỗi request, không lấy từ JWT.
  req.permissions = new Set(
    (user.roles || [])
      .filter((role) => role && Array.isArray(role.permissions))
      .flatMap((role) => role.permissions),
  );
  return next();
}

function requirePermission(...codes) {
  return (req, res, next) => {
    const missing = codes.filter((code) => !req.permissions?.has(code));
    if (missing.length) {
      return fail(
        res,
        403,
        'FORBIDDEN',
        `Bạn không có quyền thực hiện thao tác này (cần: ${missing.join(', ')}).`,
      );
    }
    return next();
  };
}

module.exports = { authenticate, requirePermission };
