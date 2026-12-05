const express = require('express');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { checkPermissionList, countUsersWithRole, missingPermissions } = require('../utils/rbac');
const {
  detail,
  escapeRegex,
  fail,
  isObjectId,
  notAllowedFields,
  pageMeta,
  parsePaging,
  parseSort,
  roleView,
} = require('../utils/http');

const router = express.Router();
const ROLE_SORT_FIELDS = ['name', 'code', 'createdAt'];
const ROLE_QUERY_FIELDS = new Set(['q', 'page', 'limit', 'sort']);

router.use(authenticate);

async function loadRole(req, res, next) {
  const roleId = req.params.roleId;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) return fail(res, 404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');
  req.targetRole = role;
  return next();
}

function bodyMustBeObject(body) {
  return body && typeof body === 'object' && !Array.isArray(body);
}

async function fullRoleView(role) {
  const userCount = await countUsersWithRole(role._id);
  return roleView(role, userCount);
}

router.get('/', requirePermission('roles:read'), async (req, res) => {
  const query = req.query;
  const details = [];
  for (const key of Object.keys(query)) {
    if (!ROLE_QUERY_FIELDS.has(key)) {
      details.push(detail(key, 'UNKNOWN_PARAMETER', `Tham số '${key}' không được hỗ trợ.`));
    }
  }

  const { page, limit } = parsePaging(query, details);
  const sortRaw = query.sort === undefined ? 'name' : query.sort;
  const sort = parseSort(sortRaw, ROLE_SORT_FIELDS, details, { name: 1 });
  if (query.q !== undefined && typeof query.q !== 'string') {
    details.push(detail('q', 'INVALID_VALUE', 'q phải là chuỗi.'));
  }
  if (details.length) {
    return fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
  }

  const filter = {};
  if (query.q !== undefined && query.q.trim()) {
    const expression = { $regex: escapeRegex(query.q.trim()), $options: 'i' };
    filter.$or = [{ name: expression }, { code: expression }];
  }

  const roles = await Role.find(filter)
    .sort({ ...sort, _id: 1 })
    .skip((page - 1) * limit)
    .limit(limit);
  const [userCounts, totalItems] = await Promise.all([
    Promise.all(roles.map((role) => countUsersWithRole(role._id))),
    Role.countDocuments(filter),
  ]);

  return res.status(200).json({
    data: roles.map((role, index) => roleView(role, userCounts[index])),
    meta: pageMeta(page, limit, totalItems),
  });
});

router.post('/', requirePermission('roles:create'), async (req, res) => {
  const body = req.body;
  if (!bodyMustBeObject(body)) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Body phải là một JSON object.', [
      detail('body', 'INVALID_TYPE', 'Body phải là một JSON object.'),
    ]);
  }

  const details = notAllowedFields(body, ['code', 'name', 'description', 'permissions']);
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!code) details.push(detail('code', 'REQUIRED', 'Mã role không được để trống.'));
  else if (!/^[a-z][a-z0-9-]{2,49}$/.test(code)) {
    details.push(detail('code', 'INVALID_VALUE', 'Mã role phải dài 3–50 ký tự, bắt đầu bằng chữ thường và chỉ gồm chữ thường, số, dấu gạch ngang.'));
  }
  if (name.length < 2 || name.length > 100) {
    details.push(detail('name', 'INVALID_VALUE', 'Tên role phải từ 2 đến 100 ký tự.'));
  }
  if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') {
    details.push(detail('description', 'INVALID_TYPE', 'description phải là chuỗi hoặc null.'));
  }
  if (details.length) return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);

  const permissions = body.permissions === undefined ? [] : body.permissions;
  const permissionError = await checkPermissionList(permissions);
  if (permissionError) {
    return fail(res, permissionError.status, permissionError.code, permissionError.message, permissionError.details);
  }

  const normalizedPermissions = [...new Set(permissions)];
  const missing = missingPermissions(normalizedPermissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, 'PRIVILEGE_ESCALATION', `Không thể cấp các quyền bạn không có: ${missing.join(', ')}.`);
  }

  if (await Role.exists({ code })) {
    return fail(res, 409, 'ROLE_CODE_EXISTS', 'Mã role đã được sử dụng.');
  }

  const role = await Role.create({
    code,
    name,
    description: typeof body.description === 'string' && body.description.trim() ? body.description.trim() : null,
    permissions: normalizedPermissions,
  });
  const result = await fullRoleView(role);
  return res.status(201).location(`${req.baseUrl}/${role.id}`).json(result);
});

router.get('/:roleId/permissions', requirePermission('roles:read'), loadRole, async (req, res) => {
  const permissions = await Permission.find({ code: { $in: req.targetRole.permissions } })
    .sort({ resource: 1, code: 1 })
    .select('code resource action description -_id');
  return res.status(200).json({
    data: permissions,
    meta: { totalItems: permissions.length },
  });
});

router.put('/:roleId/permissions', requirePermission('roles:update'), loadRole, async (req, res) => {
  const role = req.targetRole;
  if (role.isSystem) {
    return fail(res, 409, 'SYSTEM_ROLE_PROTECTED', 'Không thể thay đổi bộ quyền của vai trò hệ thống.');
  }

  const body = req.body;
  if (!bodyMustBeObject(body)) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Body phải là một JSON object.', [
      detail('body', 'INVALID_TYPE', 'Body phải là một JSON object.'),
    ]);
  }
  const details = notAllowedFields(body, ['permissions']);
  if (body.permissions === undefined) {
    details.push(detail('permissions', 'REQUIRED', 'Cần gửi mảng permissions.'));
  }
  if (details.length) return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);

  const permissionError = await checkPermissionList(body.permissions);
  if (permissionError) {
    return fail(res, permissionError.status, permissionError.code, permissionError.message, permissionError.details);
  }

  const nextPermissions = [...new Set(body.permissions)];
  const oldSet = new Set(role.permissions);
  const nextSet = new Set(nextPermissions);
  const changedPermissions = [
    ...role.permissions.filter((code) => !nextSet.has(code)),
    ...nextPermissions.filter((code) => !oldSet.has(code)),
  ];
  const missing = missingPermissions(changedPermissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, 'PRIVILEGE_ESCALATION', `Không thể thêm hoặc gỡ quyền bạn không có: ${missing.join(', ')}.`);
  }

  role.permissions = nextPermissions;
  await role.save();
  return res.status(200).json(await fullRoleView(role));
});

router.get('/:roleId', requirePermission('roles:read'), loadRole, async (req, res) =>
  res.status(200).json(await fullRoleView(req.targetRole)),
);

router.patch('/:roleId', requirePermission('roles:update'), loadRole, async (req, res) => {
  const body = req.body;
  if (!bodyMustBeObject(body)) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Body phải là một JSON object.', [
      detail('body', 'INVALID_TYPE', 'Body phải là một JSON object.'),
    ]);
  }

  const details = notAllowedFields(body, ['name', 'description']);
  if (Object.keys(body).length === 0) {
    details.push(detail('body', 'EMPTY', 'Cần gửi ít nhất một trường để cập nhật.'));
  }
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.trim().length > 100)) {
    details.push(detail('name', 'INVALID_VALUE', 'Tên role phải từ 2 đến 100 ký tự.'));
  }
  if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') {
    details.push(detail('description', 'INVALID_TYPE', 'description phải là chuỗi hoặc null.'));
  }
  if (details.length) return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);

  if (body.name !== undefined) req.targetRole.name = body.name.trim();
  if (body.description !== undefined) {
    req.targetRole.description = typeof body.description === 'string' && body.description.trim()
      ? body.description.trim()
      : null;
  }
  await req.targetRole.save();
  return res.status(200).json(await fullRoleView(req.targetRole));
});

router.delete('/:roleId', requirePermission('roles:delete'), loadRole, async (req, res) => {
  const role = req.targetRole;
  if (role.isSystem) {
    return fail(res, 409, 'SYSTEM_ROLE_PROTECTED', 'Không thể xóa vai trò hệ thống.');
  }
  if ((await countUsersWithRole(role._id)) > 0) {
    return fail(res, 409, 'ROLE_IN_USE', 'Không thể xóa vai trò đang được gán cho người dùng.');
  }
  await Role.deleteOne({ _id: role._id });
  return res.status(204).end();
});

module.exports = router;
