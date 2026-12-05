const mongoose = require('mongoose');

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (Array.isArray(details) && details.length > 0) error.details = details;
  return res.status(status).json({ error });
}

const detail = (field, issue, message) => ({ field, issue, message });

function notAllowedFields(body, allowed) {
  return Object.keys(body || {})
    .filter((field) => !allowed.includes(field))
    .map((field) => detail(field, 'FIELD_NOT_ALLOWED', `Trường '${field}' không được phép gửi lên endpoint này.`));
}

function isObjectId(value) {
  return (
    typeof value === 'string' &&
    mongoose.isValidObjectId(value) &&
    String(new mongoose.Types.ObjectId(value)) === value
  );
}

const roleSummary = (role) => ({
  id: String(role._id),
  code: role.code,
  name: role.name,
});

function userView(user) {
  return {
    id: String(user._id),
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    status: user.status,
    roles: (user.roles || []).filter((role) => role && role.code).map(roleSummary),
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function roleView(role, userCount = 0) {
  return {
    id: String(role._id),
    code: role.code,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: [...(role.permissions || [])],
    userCount,
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

function parsePaging(query, details) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) {
    details.push(detail('page', 'INVALID_VALUE', 'page phải là số nguyên ≥ 1.'));
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    details.push(detail('limit', 'OUT_OF_RANGE', 'limit phải trong khoảng 1–100.'));
  }
  return { page, limit };
}

function parseSort(raw, allowed, details, defaultSort) {
  if (typeof raw !== 'string' || !raw.trim()) {
    details.push(detail('sort', 'INVALID_VALUE', 'sort phải là chuỗi trường được phép sắp xếp.'));
    return {};
  }

  const sort = {};
  for (const part of raw.split(',').map((item) => item.trim())) {
    const field = part.replace(/^-/, '');
    if (!field || !allowed.includes(field)) {
      details.push(detail('sort', 'FIELD_NOT_SORTABLE', `Không sắp xếp được theo '${field}'.`));
      continue;
    }
    sort[field] = part.startsWith('-') ? -1 : 1;
  }
  return Object.keys(sort).length ? sort : defaultSort;
}

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pageMeta = (page, limit, totalItems) => ({
  page,
  limit,
  totalItems,
  totalPages: Math.max(1, Math.ceil(totalItems / limit)),
});

function duplicateKeyError(err) {
  const fields = Object.keys(err.keyPattern || err.keyValue || {});
  if (fields.includes('email')) {
    return { code: 'EMAIL_ALREADY_EXISTS', message: 'Email đã được sử dụng.' };
  }
  if (fields.includes('code')) {
    return { code: 'ROLE_CODE_EXISTS', message: 'Mã role đã được sử dụng.' };
  }
  return { code: 'CONFLICT', message: 'Dữ liệu bị trùng.' };
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err.type === 'entity.parse.failed') {
    return fail(res, 400, 'MALFORMED_JSON', 'Body không phải JSON hợp lệ.');
  }

  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((item) =>
      detail(item.path, item.kind === 'required' ? 'REQUIRED' : 'INVALID_VALUE', item.message),
    );
    return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
  }

  if (err.code === 11000) {
    const conflict = duplicateKeyError(err);
    return fail(res, 409, conflict.code, conflict.message);
  }

  // Ghi chi tiết ở server để chẩn đoán; không gửi stack trace hoặc query cho client.
  console.error(err);
  return fail(res, 500, 'INTERNAL_ERROR', 'Đã có lỗi phía server. Vui lòng thử lại sau.');
}

module.exports = {
  fail,
  detail,
  errorHandler,
  isObjectId,
  userView,
  notAllowedFields,
  parsePaging,
  parseSort,
  escapeRegex,
  pageMeta,
  roleSummary,
  roleView,
};
