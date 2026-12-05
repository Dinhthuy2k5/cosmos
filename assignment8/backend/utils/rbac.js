const Role = require('../models/Role');
const User = require('../models/User');
const Permission = require('../models/Permission');
const { detail } = require('./http');

function missingPermissions(codes, myPermissions) {
  return [...new Set(codes)].filter((code) => !myPermissions.has(code));
}

async function checkPermissionList(codes) {
  if (!Array.isArray(codes) || !codes.every((code) => typeof code === 'string')) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Dữ liệu đầu vào không hợp lệ.',
      details: [detail('permissions', 'INVALID_TYPE', 'permissions phải là mảng mã quyền dạng chuỗi.')],
    };
  }

  const uniqueCodes = [...new Set(codes)];
  const knownCodes = new Set(
    (await Permission.find({ code: { $in: uniqueCodes } }).select('code').lean()).map((item) => item.code),
  );
  const unknownCodes = uniqueCodes.filter((code) => !knownCodes.has(code));
  if (unknownCodes.length) {
    return {
      status: 400,
      code: 'PERMISSION_NOT_FOUND',
      message: 'Có mã quyền không tồn tại trong danh mục.',
      details: unknownCodes.map((code) => detail('permissions', 'NOT_FOUND', `Quyền '${code}' không tồn tại.`)),
    };
  }

  return null;
}

const countUsersWithRole = (roleId) =>
  User.countDocuments({ roles: roleId, status: { $ne: 'deleted' } });

async function isLastSuperAdmin(user) {
  if (user.status !== 'active') return false;

  const superAdminRole = await Role.findOne({ code: 'super-admin' }).select('_id');
  if (!superAdminRole) return false;

  const hasSuperAdmin = (user.roles || []).some(
    (role) => String(role._id || role) === String(superAdminRole._id),
  );
  if (!hasSuperAdmin) return false;

  const otherActiveAdmins = await User.countDocuments({
    _id: { $ne: user._id },
    status: 'active',
    roles: superAdminRole._id,
  });
  return otherActiveAdmins === 0;
}

module.exports = { missingPermissions, isLastSuperAdmin, checkPermissionList, countUsersWithRole };
