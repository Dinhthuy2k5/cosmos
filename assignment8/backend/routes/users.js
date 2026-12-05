const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Role = require('../models/Role');
const { authenticate, requirePermission } = require('../middleware/auth');
const { isLastSuperAdmin, missingPermissions } = require('../utils/rbac');
const {
  detail,
  escapeRegex,
  fail,
  isObjectId,
  notAllowedFields,
  pageMeta,
  parsePaging,
  parseSort,
  roleSummary,
  userView,
} = require('../utils/http');

const router = express.Router();
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const USER_SORT_FIELDS = ['fullName', 'email', 'createdAt', 'lastLoginAt'];
const USER_QUERY_FIELDS = new Set(['q', 'status', 'roleId', 'sort', 'page', 'limit']);

router.use(authenticate);

async function loadUser(req, res, next) {
  const { userId } = req.params;
  const user = isObjectId(userId)
    ? await User.findOne({ _id: userId, status: { $ne: 'deleted' } }).populate('roles')
    : null;
  if (!user) return fail(res, 404, 'USER_NOT_FOUND', 'Không tìm thấy người dùng.');
  req.targetUser = user;
  return next();
}

async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) return fail(res, 404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');
  req.targetRole = role;
  return next();
}

router.get('/', requirePermission('users:read'), async (req, res) => {
  const query = req.query;
  const details = [];

  for (const key of Object.keys(query)) {
    if (!USER_QUERY_FIELDS.has(key)) {
      details.push(detail(key, 'UNKNOWN_PARAMETER', `Tham số '${key}' không được hỗ trợ.`));
    }
  }

  const { page, limit } = parsePaging(query, details);
  const sortRaw = query.sort === undefined ? '-createdAt' : query.sort;
  const sort = parseSort(sortRaw, USER_SORT_FIELDS, details, { createdAt: -1 });

  if (query.status !== undefined && !['active', 'locked'].includes(query.status)) {
    details.push(detail('status', 'INVALID_VALUE', 'status phải là active hoặc locked.'));
  }
  if (query.roleId !== undefined && (typeof query.roleId !== 'string' || !isObjectId(query.roleId))) {
    details.push(detail('roleId', 'INVALID_VALUE', 'roleId phải là ObjectId hợp lệ.'));
  }
  if (query.q !== undefined) {
    if (typeof query.q !== 'string' || query.q.trim().length < 2) {
      details.push(detail('q', 'INVALID_VALUE', 'q phải có ít nhất 2 ký tự.'));
    }
  }

  if (details.length) {
    return fail(res, 400, 'INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', details);
  }

  const filter = { status: query.status || { $ne: 'deleted' } };
  if (query.roleId) filter.roles = query.roleId;
  if (query.q !== undefined) {
    const escaped = escapeRegex(query.q.trim());
    const expression = { $regex: escaped, $options: 'i' };
    filter.$or = [{ fullName: expression }, { email: expression }];
  }

  const [users, totalItems] = await Promise.all([
    User.find(filter)
      .sort({ ...sort, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('roles'),
    User.countDocuments(filter),
  ]);

  return res.status(200).json({
    data: users.map(userView),
    meta: pageMeta(page, limit, totalItems),
  });
});

router.post('/', requirePermission('users:create'), async (req, res) => {
  const body = req.body;
  const details = [];
  const allowedFields = ['email', 'fullName', 'phone', 'password', 'roleIds'];

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Body phải là một JSON object.', [
      detail('body', 'INVALID_TYPE', 'Body phải là một JSON object.'),
    ]);
  }
  details.push(...notAllowedFields(body, allowedFields));

  if (typeof body.email !== 'string' || !/^\S+@\S+\.\S+$/.test(body.email.trim())) {
    details.push(detail('email', 'INVALID_VALUE', 'Email không đúng định dạng.'));
  }
  if (typeof body.fullName !== 'string' || body.fullName.trim().length < 2 || body.fullName.trim().length > 100) {
    details.push(detail('fullName', 'INVALID_VALUE', 'Họ tên phải từ 2 đến 100 ký tự.'));
  }
  if (body.phone !== undefined && body.phone !== null && body.phone !== '') {
    if (typeof body.phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(body.phone.trim())) {
      details.push(detail('phone', 'INVALID_VALUE', 'Số điện thoại phải theo định dạng E.164, ví dụ +84912345678.'));
    }
  }
  if (typeof body.password !== 'string' || !body.password) {
    details.push(detail('password', 'REQUIRED', 'Mật khẩu không được để trống.'));
  } else if (!PASSWORD_RE.test(body.password)) {
    details.push(detail('password', 'WEAK_PASSWORD', 'Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.'));
  }

  let roleIds = [];
  if (body.roleIds !== undefined) {
    if (!Array.isArray(body.roleIds) || !body.roleIds.every((id) => typeof id === 'string' && isObjectId(id))) {
      details.push(detail('roleIds', 'INVALID_VALUE', 'roleIds phải là mảng ObjectId hợp lệ.'));
    } else {
      roleIds = [...new Set(body.roleIds)];
    }
  }

  if (details.length) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
  }

  let roles;
  if (roleIds.length) {
    if (!req.permissions.has('roles:assign')) {
      return fail(res, 403, 'FORBIDDEN', 'Gán vai trò khi tạo người dùng cần quyền roles:assign.');
    }
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) {
      return fail(res, 400, 'ROLE_NOT_FOUND', 'Có role không tồn tại trong roleIds.');
    }
    const requestedPermissions = roles.flatMap((role) => role.permissions);
    const missing = missingPermissions(requestedPermissions, req.permissions);
    if (missing.length) {
      return fail(res, 403, 'PRIVILEGE_ESCALATION', `Không thể gán role vì bạn không có quyền: ${missing.join(', ')}.`);
    }
  } else {
    const memberRole = await Role.findOne({ code: 'member' });
    if (!memberRole) {
      return fail(res, 500, 'INTERNAL_ERROR', 'Chưa có role member. Hãy chạy seed trước.');
    }
    roles = [memberRole];
  }

  const email = body.email.trim().toLowerCase();
  if (await User.exists({ email })) {
    return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
  }

  const user = await User.create({
    email,
    fullName: body.fullName.trim(),
    phone: typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null,
    passwordHash: await bcrypt.hash(body.password, 10),
    roles: roles.map((role) => role._id),
  });
  await user.populate('roles');

  return res
    .status(201)
    .location(`${req.baseUrl}/${user.id}`)
    .json(userView(user));
});

router.get('/:userId/roles', requirePermission('users:read'), loadUser, (req, res) => {
  const roles = (req.targetUser.roles || []).filter((role) => role && role.code).map(roleSummary);
  return res.status(200).json({ data: roles, meta: { totalItems: roles.length } });
});

router.put(
  '/:userId/roles/:roleId',
  requirePermission('roles:assign'),
  loadUser,
  loadRole,
  async (req, res) => {
    const missing = missingPermissions(req.targetRole.permissions, req.permissions);
    if (missing.length) {
      return fail(
        res,
        403,
        'PRIVILEGE_ESCALATION',
        `Không thể gán role '${req.targetRole.code}' vì bạn không có quyền: ${missing.join(', ')}.`,
      );
    }

    await User.updateOne(
      { _id: req.targetUser._id },
      { $addToSet: { roles: req.targetRole._id } },
    );
    return res.status(204).end();
  },
);

router.delete(
  '/:userId/roles/:roleId',
  requirePermission('roles:assign'),
  loadUser,
  loadRole,
  async (req, res) => {
    const target = req.targetUser;
    const role = req.targetRole;
    const hasRole = (target.roles || []).some((item) => String(item._id || item) === String(role._id));
    if (!hasRole) return res.status(204).end();

    if (String(target._id) === String(req.user._id)) {
      return fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Bạn không thể tự gỡ vai trò của chính mình.');
    }

    const missing = missingPermissions(role.permissions, req.permissions);
    if (missing.length) {
      return fail(
        res,
        403,
        'PRIVILEGE_ESCALATION',
        `Không thể gỡ role '${role.code}' vì bạn không có quyền: ${missing.join(', ')}.`,
      );
    }

    if (role.code === 'super-admin' && (await isLastSuperAdmin(target))) {
      return fail(res, 409, 'LAST_SUPER_ADMIN', 'Không thể gỡ super-admin cuối cùng đang hoạt động.');
    }

    await User.updateOne({ _id: target._id }, { $pull: { roles: role._id } });
    return res.status(204).end();
  },
);

router.get('/:userId', requirePermission('users:read'), loadUser, (req, res) =>
  res.status(200).json(userView(req.targetUser)),
);

router.patch('/:userId', requirePermission('users:update'), loadUser, async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Body phải là một JSON object.', [
      detail('body', 'INVALID_TYPE', 'Body phải là một JSON object.'),
    ]);
  }

  const allowedFields = ['fullName', 'phone', 'email', 'status'];
  const details = notAllowedFields(body, allowedFields);
  if (Object.keys(body).length === 0) {
    details.push(detail('body', 'EMPTY', 'Cần gửi ít nhất một trường để cập nhật.'));
  }
  if (body.fullName !== undefined && (typeof body.fullName !== 'string' || body.fullName.trim().length < 2 || body.fullName.trim().length > 100)) {
    details.push(detail('fullName', 'INVALID_VALUE', 'Họ tên phải từ 2 đến 100 ký tự.'));
  }
  if (body.email !== undefined && (typeof body.email !== 'string' || !/^\S+@\S+\.\S+$/.test(body.email.trim()))) {
    details.push(detail('email', 'INVALID_VALUE', 'Email không đúng định dạng.'));
  }
  if (body.phone !== undefined && body.phone !== null && body.phone !== '') {
    if (typeof body.phone !== 'string' || !/^\+[1-9]\d{7,14}$/.test(body.phone.trim())) {
      details.push(detail('phone', 'INVALID_VALUE', 'Số điện thoại phải theo định dạng E.164, ví dụ +84912345678.'));
    }
  }
  if (body.status !== undefined && !['active', 'locked'].includes(body.status)) {
    details.push(detail('status', 'INVALID_VALUE', 'status chỉ nhận active hoặc locked.'));
  }
  if (details.length) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ.', details);
  }

  const user = req.targetUser;
  if (body.status === 'locked' && String(user._id) === String(req.user._id)) {
    return fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Bạn không thể tự khóa tài khoản của chính mình.');
  }
  if (body.status === 'locked' && (await isLastSuperAdmin(user))) {
    return fail(res, 409, 'LAST_SUPER_ADMIN', 'Không thể khóa super-admin cuối cùng đang hoạt động.');
  }

  if (body.email !== undefined) {
    const email = body.email.trim().toLowerCase();
    if (email !== user.email && (await User.exists({ email }))) {
      return fail(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã được sử dụng.');
    }
    user.email = email;
  }
  if (body.fullName !== undefined) user.fullName = body.fullName.trim();
  if (body.phone !== undefined) {
    user.phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
  }
  if (body.status !== undefined) user.status = body.status;

  await user.save();
  return res.status(200).json(userView(user));
});

router.delete('/:userId', requirePermission('users:delete'), loadUser, async (req, res) => {
  const user = req.targetUser;
  if (String(user._id) === String(req.user._id)) {
    return fail(res, 403, 'SELF_ACTION_FORBIDDEN', 'Bạn không thể xóa tài khoản của chính mình.');
  }
  if (await isLastSuperAdmin(user)) {
    return fail(res, 409, 'LAST_SUPER_ADMIN', 'Không thể xóa super-admin cuối cùng đang hoạt động.');
  }

  user.status = 'deleted';
  await user.save();
  return res.status(204).end();
});

module.exports = router;
