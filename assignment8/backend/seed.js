const path = require('node:path');
const dotenv = require('dotenv');
dotenv.config({ path: path.join(__dirname, '.env') });

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Permission = require('./models/Permission');
const Role = require('./models/Role');
const User = require('./models/User');

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const permissions = [
  ['users:read', 'Xem danh sách và chi tiết người dùng'],
  ['users:create', 'Tạo người dùng'],
  ['users:update', 'Sửa thông tin, khóa/mở khóa người dùng'],
  ['users:delete', 'Xóa người dùng'],
  ['roles:read', 'Xem vai trò và quyền của vai trò'],
  ['roles:create', 'Tạo vai trò'],
  ['roles:update', 'Sửa vai trò, thay bộ quyền của vai trò'],
  ['roles:delete', 'Xóa vai trò'],
  ['roles:assign', 'Gán/gỡ vai trò cho người dùng'],
  ['permissions:read', 'Xem danh mục quyền'],
].map(([code, description]) => {
  const [resource, action] = code.split(':');
  return { code, resource, action, description };
});

const allPermissions = permissions.map(({ code }) => code);
const systemRoles = [
  {
    code: 'super-admin',
    name: 'Quản trị viên tối cao',
    description: 'Vai trò hệ thống có toàn bộ quyền.',
    isSystem: true,
    permissions: allPermissions,
  },
  {
    code: 'user-manager',
    name: 'Quản lý người dùng',
    description: 'Quản lý người dùng và gán các vai trò nằm trong phạm vi quyền.',
    isSystem: true,
    permissions: ['users:read', 'users:create', 'users:update', 'roles:read', 'roles:assign', 'permissions:read'],
  },
  {
    code: 'auditor',
    name: 'Kiểm toán viên',
    description: 'Chỉ xem người dùng, vai trò và danh mục quyền.',
    isSystem: true,
    permissions: ['users:read', 'roles:read', 'permissions:read'],
  },
  {
    code: 'member',
    name: 'Thành viên',
    description: 'Vai trò mặc định cho người dùng mới.',
    isSystem: true,
    permissions: [],
  },
];

const demoRole = {
  code: 'data-reviewer',
  name: 'Người rà soát dữ liệu',
  description: 'Ví dụ role tự tạo, được gán cho một tài khoản mẫu.',
  isSystem: false,
  permissions: ['users:read', 'roles:read'],
};

// Danh tính mẫu dùng miền example.com dành cho tài liệu; có thể thay sau bằng dữ liệu nhóm.
const demoUsers = [
  { email: 'user.manager@example.com', fullName: 'Trần Minh Quản', roleCodes: ['user-manager'] },
  { email: 'auditor@example.com', fullName: 'Lê Hoài An', roleCodes: ['auditor'] },
  { email: 'member@example.com', fullName: 'Phạm Huy Bình', roleCodes: ['member'] },
  { email: 'reviewer@example.com', fullName: 'Đỗ Khánh Linh', roleCodes: ['member', 'data-reviewer'] },
];

function requireSeedConfig() {
  const required = ['MONGODB_URI', 'ADMIN_FULL_NAME', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD'];
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) {
    throw new Error(`Thiếu cấu hình trong .env: ${missing.join(', ')}`);
  }

  if (process.env.ADMIN_FULL_NAME.trim().length < 2) {
    throw new Error('ADMIN_FULL_NAME phải có ít nhất 2 ký tự.');
  }
  if (!/^\S+@\S+\.\S+$/.test(process.env.ADMIN_EMAIL.trim())) {
    throw new Error('ADMIN_EMAIL không đúng định dạng.');
  }
  for (const key of ['ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD']) {
    if (!PASSWORD_RE.test(process.env[key])) {
      throw new Error(`${key} phải dài ít nhất 8 ký tự và có chữ hoa, chữ số, ký tự đặc biệt.`);
    }
  }
}

async function upsertByCode(model, item) {
  return model.findOneAndUpdate(
    { code: item.code },
    { $set: item },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
}

async function upsertUser({ email, fullName, password, roleCodes }, roleIds) {
  const normalizedEmail = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);
  await User.findOneAndUpdate(
    { email: normalizedEmail },
    {
      $set: {
        email: normalizedEmail,
        fullName: fullName.trim(),
        phone: null,
        passwordHash,
        status: 'active',
        roles: roleCodes.map((code) => roleIds.get(code)),
      },
      $setOnInsert: { lastLoginAt: null },
    },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
}

async function seed() {
  requireSeedConfig();
  await mongoose.connect(process.env.MONGODB_URI);

  try {
    await Permission.bulkWrite(
      permissions.map((permission) => ({
        updateOne: { filter: { code: permission.code }, update: { $set: permission }, upsert: true },
      })),
    );

    const roles = [];
    for (const role of [...systemRoles, demoRole]) roles.push(await upsertByCode(Role, role));
    const roleIds = new Map(roles.map((role) => [role.code, role._id]));

    const student = {
      email: process.env.ADMIN_EMAIL,
      fullName: process.env.ADMIN_FULL_NAME,
      password: process.env.ADMIN_PASSWORD,
      roleCodes: ['super-admin'],
    };
    await upsertUser(student, roleIds);

    for (const demoUser of demoUsers) {
      await upsertUser({ ...demoUser, password: process.env.SEED_DEMO_PASSWORD }, roleIds);
    }

    console.log(`Seed hoàn tất: ${permissions.length} permissions, ${roles.length} roles, ${demoUsers.length + 1} users.`);
    console.log('Tài khoản mẫu dùng chung mật khẩu SEED_DEMO_PASSWORD; mật khẩu không được in ra log.');
    console.log('Seed chỉ upsert các bản ghi mẫu, không xóa dữ liệu khác trong database.');
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch((err) => {
  console.error(`Seed thất bại: ${err.message}`);
  process.exitCode = 1;
});
