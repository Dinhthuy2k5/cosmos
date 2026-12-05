const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const API_BASE = (process.env.API_BASE_URL || 'http://127.0.0.1:3001/api/v1').replace(/\/$/, '');
const TEST_PASSWORD = 'ApiTest@2026';
const runId = `${Date.now()}-${randomUUID().slice(0, 8)}`;

async function request(endpoint, { method = 'GET', token, body, rawBody, headers: extraHeaders = {} } = {}) {
  const headers = { Accept: 'application/json', ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      method,
      headers,
      ...(rawBody !== undefined ? { body: rawBody } : body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (err) {
    throw new Error(`Không kết nối được API tại ${API_BASE}. Hãy chạy npm run dev trước. ${err.message}`);
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, headers: response.headers, data };
}

function expectStatus(response, status, label) {
  assert.equal(
    response.status,
    status,
    `${label}: mong đợi HTTP ${status}, nhận ${response.status}; body=${JSON.stringify(response.data)}`,
  );
}

async function login(email, password) {
  const response = await request('/auth/tokens', {
    method: 'POST',
    body: { grantType: 'password', email, password },
  });
  expectStatus(response, 200, `Đăng nhập ${email}`);
  assert.equal(response.data?.tokenType, 'Bearer');
  assert.ok(response.data?.accessToken, 'Response đăng nhập thiếu accessToken.');
  return response.data.accessToken;
}

function skipWithoutUser(t, userId) {
  if (userId) return false;
  t.skip('Bỏ qua vì bước tạo user test chưa thành công.');
  return true;
}

test('Assignment 8 — auth và API người dùng/RBAC', async (t) => {
  for (const key of ['ADMIN_EMAIL', 'ADMIN_PASSWORD', 'SEED_DEMO_PASSWORD']) {
    assert.ok(process.env[key]?.trim(), `Thiếu ${key} trong assignment8/backend/.env.`);
  }

  let adminToken;
  let admin;
  let managerToken;
  let memberToken;
  let auditorToken;
  let managerUserId;
  let managerRoleId;
  let superAdminRoleId;
  let dataReviewerRoleId;
  let testUserId;
  let testRoleId;
  let roleUseUserId;
  let roleEditorRoleId;
  let roleEditorUserId;
  let unexpectedEscalationUserId;

  // Kiểm tra API đang chạy và lấy các token/tài nguyên mẫu đã seed.
  adminToken = await login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  const meResponse = await request('/me', { token: adminToken });
  expectStatus(meResponse, 200, 'GET /me');
  admin = meResponse.data;
  superAdminRoleId = admin.roles?.find((role) => role.code === 'super-admin')?.id;
  assert.ok(superAdminRoleId, 'Tài khoản ADMIN_EMAIL chưa có role super-admin; chạy lại npm run seed.');
  assert.equal(Object.hasOwn(admin, 'passwordHash'), false, '/me không được trả passwordHash.');

  managerToken = await login('user.manager@example.com', process.env.SEED_DEMO_PASSWORD);
  auditorToken = await login('auditor@example.com', process.env.SEED_DEMO_PASSWORD);
  memberToken = await login('member@example.com', process.env.SEED_DEMO_PASSWORD);

  const managerMe = await request('/me', { token: managerToken });
  expectStatus(managerMe, 200, 'GET /me của user-manager');
  managerUserId = managerMe.data.id;
  managerRoleId = managerMe.data.roles?.find((role) => role.code === 'user-manager')?.id;
  assert.ok(managerRoleId, 'Tài khoản mẫu thiếu role user-manager; chạy lại npm run seed.');

  const reviewerSearch = await request('/users?q=reviewer&limit=100', { token: adminToken });
  expectStatus(reviewerSearch, 200, 'Tìm user mẫu reviewer');
  const reviewerUser = reviewerSearch.data.data.find((user) => user.email === 'reviewer@example.com');
  assert.ok(reviewerUser, 'Thiếu reviewer@example.com; chạy lại npm run seed.');
  const reviewerRoles = await request(`/users/${reviewerUser.id}/roles`, { token: adminToken });
  expectStatus(reviewerRoles, 200, 'GET roles của reviewer mẫu');
  dataReviewerRoleId = reviewerRoles.data.data.find((role) => role.code === 'data-reviewer')?.id;
  assert.ok(dataReviewerRoleId, 'Thiếu role data-reviewer; chạy lại npm run seed.');

  const email = `api-test-${runId}@example.com`;
  const testUserPayload = {
    email,
    fullName: 'Nguyen API Test User',
    phone: '+84912345678',
    password: TEST_PASSWORD,
  };
  try {
    await t.test('Thiếu token bị 401', async () => {
      const response = await request('/users');
      expectStatus(response, 401, 'GET /users không token');
      assert.equal(response.data?.error?.code, 'UNAUTHENTICATED');
    });

    await t.test('GET /me trả hồ sơ và quyền hiệu lực, không lộ hash', async () => {
      assert.equal(meResponse.status, 200);
      assert.equal(meResponse.data.status, 'active');
      assert.ok(Array.isArray(meResponse.data.permissions));
      assert.deepEqual(meResponse.data.permissions, [...meResponse.data.permissions].sort());
      assert.equal(Object.hasOwn(meResponse.data, 'passwordHash'), false);
    });

    await t.test('Danh sách có phân trang và loại user đã xóa mềm', async () => {
      const response = await request('/users?page=1&limit=5&sort=-createdAt', { token: adminToken });
      expectStatus(response, 200, 'GET /users');
      assert.ok(Array.isArray(response.data.data));
      assert.equal(response.data.meta.page, 1);
      assert.equal(response.data.meta.limit, 5);
      assert.ok(Number.isInteger(response.data.meta.totalItems));
      assert.ok(response.data.data.every((user) => user.status !== 'deleted'));
    });

    await t.test('T03 auditor xem đúng trang, giới hạn và thứ tự fullName', async () => {
      const response = await request('/users?page=2&limit=3&sort=fullName', { token: auditorToken });
      expectStatus(response, 200, 'T03 GET /users trang 2');
      assert.equal(response.data.meta.page, 2);
      assert.equal(response.data.meta.limit, 3);
      assert.ok(Number.isInteger(response.data.meta.totalItems));
      assert.equal(response.data.meta.totalPages, Math.ceil(response.data.meta.totalItems / 3));
      assert.ok(response.data.data.length <= 3);
      const names = response.data.data.map((user) => user.fullName);
      assert.deepEqual(names, [...names].sort());
    });

    await t.test('Query không hợp lệ trả 400 INVALID_QUERY_PARAMETER', async () => {
      for (const query of ['q=a', 'limit=500', 'sort=password']) {
        const response = await request(`/users?${query}`, { token: adminToken });
        expectStatus(response, 400, `GET /users?${query}`);
        assert.equal(response.data?.error?.code, 'INVALID_QUERY_PARAMETER');
      }
    });

    await t.test('Member bị chặn khỏi GET /users', async () => {
      const response = await request('/users', { token: memberToken });
      expectStatus(response, 403, 'GET /users bằng member');
      assert.equal(response.data?.error?.code, 'FORBIDDEN');
    });

    await t.test('T12 user-manager không được tự khóa tài khoản', async () => {
      const response = await request(`/users/${managerUserId}`, {
        method: 'PATCH', token: managerToken, body: { status: 'locked' },
      });
      expectStatus(response, 403, 'T12 tự khóa tài khoản');
      assert.equal(response.data?.error?.code, 'SELF_ACTION_FORBIDDEN');
    });

    let createResponse;
    await t.test('Tạo user hợp lệ trả 201, Location và role member mặc định', async () => {
      createResponse = await request('/users', {
        method: 'POST',
        token: managerToken,
        body: testUserPayload,
      });
      expectStatus(createResponse, 201, 'POST /users');
      testUserId = createResponse.data?.id;
      assert.ok(testUserId, 'Response tạo user thiếu id.');
      assert.ok(createResponse.headers.get('location'), 'Response tạo user thiếu Location.');
      assert.equal(Object.hasOwn(createResponse.data, 'passwordHash'), false);
    });

    await t.test('T04 auditor tìm theo tên và lọc active', async () => {
      const response = await request('/users?q=nguyen&status=active', { token: auditorToken });
      expectStatus(response, 200, 'T04 GET /users tìm kiếm và lọc');
      assert.ok(response.data.data.length > 0, 'Cần có user fixture khớp q=nguyen.');
      assert.ok(response.data.data.every((user) => user.status === 'active'));
      assert.ok(response.data.data.every((user) => /nguyen/i.test(user.fullName) || /nguyen/i.test(user.email)));
    });

    await t.test('T16 member không được xóa user', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const response = await request(`/users/${testUserId}`, { method: 'DELETE', token: memberToken });
      expectStatus(response, 403, 'T16 DELETE /users bằng member');
      assert.equal(response.data?.error?.code, 'FORBIDDEN');
    });

    await t.test('User mới mặc định có role member', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const response = await request(`/users/${testUserId}/roles`, { token: adminToken });
      expectStatus(response, 200, 'GET /users/:id/roles');
      assert.ok(response.data.data.some((role) => role.code === 'member'));
    });

    await t.test('GET chi tiết và tìm kiếm user', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const detailResponse = await request(`/users/${testUserId}`, { token: adminToken });
      expectStatus(detailResponse, 200, 'GET /users/:id');
      assert.equal(detailResponse.data.email, email);

      const searchResponse = await request(`/users?q=${encodeURIComponent(email.slice(0, 12))}`, { token: adminToken });
      expectStatus(searchResponse, 200, 'GET /users?q=...');
      assert.ok(searchResponse.data.data.some((user) => user.id === testUserId));
    });

    await t.test('Email trùng trả 409 EMAIL_ALREADY_EXISTS', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const response = await request('/users', { method: 'POST', token: managerToken, body: testUserPayload });
      expectStatus(response, 409, 'POST /users email trùng');
      assert.equal(response.data?.error?.code, 'EMAIL_ALREADY_EXISTS');
    });

    await t.test('Mật khẩu yếu trả 400 WEAK_PASSWORD', async () => {
      const response = await request('/users', {
        method: 'POST',
        token: managerToken,
        body: { ...testUserPayload, email: `weak-${runId}@example.com`, password: '123' },
      });
      expectStatus(response, 400, 'POST /users mật khẩu yếu');
      assert.equal(response.data?.error?.code, 'VALIDATION_ERROR');
      assert.ok(response.data.error.details.some((item) => item.issue === 'WEAK_PASSWORD'));
    });

    await t.test('PATCH cập nhật một phần và giữ nguyên trường khác', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const response = await request(`/users/${testUserId}`, {
        method: 'PATCH',
        token: managerToken,
        body: { phone: '+84911222333' },
      });
      expectStatus(response, 200, 'PATCH /users/:id');
      assert.equal(response.data.fullName, 'Nguyen API Test User');
      assert.equal(response.data.email, email);
      assert.equal(response.data.phone, '+84911222333');
    });

    await t.test('PATCH không nhận roles', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const response = await request(`/users/${testUserId}`, {
        method: 'PATCH',
        token: managerToken,
        body: { roles: [] },
      });
      expectStatus(response, 400, 'PATCH /users/:id roles');
      assert.ok(response.data.error.details.some((item) => item.issue === 'FIELD_NOT_ALLOWED'));
    });

    await t.test('Khóa tài khoản chặn đăng nhập, mở khóa cho phép tiếp tục', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const lockResponse = await request(`/users/${testUserId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'locked' },
      });
      expectStatus(lockResponse, 200, 'Khóa user test');

      const lockedLogin = await request('/auth/tokens', {
        method: 'POST',
        body: { grantType: 'password', email, password: TEST_PASSWORD },
      });
      expectStatus(lockedLogin, 403, 'Đăng nhập user đang khóa');
      assert.equal(lockedLogin.data?.error?.code, 'ACCOUNT_LOCKED');

      const unlockResponse = await request(`/users/${testUserId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'active' },
      });
      expectStatus(unlockResponse, 200, 'Mở khóa user test');
    });

    await t.test('Gán role idempotent, đọc được, rồi gỡ role', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      for (let i = 0; i < 2; i += 1) {
        const putResponse = await request(`/users/${testUserId}/roles/${dataReviewerRoleId}`, {
          method: 'PUT',
          token: adminToken,
        });
        expectStatus(putResponse, 204, `PUT role lần ${i + 1}`);
      }
      const afterPut = await request(`/users/${testUserId}/roles`, { token: adminToken });
      expectStatus(afterPut, 200, 'GET roles sau PUT');
      assert.equal(afterPut.data.data.filter((role) => role.code === 'data-reviewer').length, 1);

      const deleteResponse = await request(`/users/${testUserId}/roles/${dataReviewerRoleId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      expectStatus(deleteResponse, 204, 'DELETE role khỏi user');
    });

    await t.test('T13 user-manager gán role auditor hai lần mà không nhân đôi', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const roles = await request('/roles?q=auditor', { token: managerToken });
      expectStatus(roles, 200, 'Tìm role auditor');
      const auditorRoleId = roles.data.data.find((role) => role.code === 'auditor')?.id;
      assert.ok(auditorRoleId, 'Thiếu role auditor trong seed.');
      for (let i = 0; i < 2; i += 1) {
        const assigned = await request(`/users/${testUserId}/roles/${auditorRoleId}`, { method: 'PUT', token: managerToken });
        expectStatus(assigned, 204, `T13 gán auditor lần ${i + 1}`);
      }
      const currentRoles = await request(`/users/${testUserId}/roles`, { token: managerToken });
      expectStatus(currentRoles, 200, 'Đọc role sau khi gán auditor');
      assert.equal(currentRoles.data.data.filter((role) => role.code === 'auditor').length, 1);
    });

    await t.test('T14 user-manager không được gán super-admin', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const response = await request(`/users/${testUserId}/roles/${superAdminRoleId}`, {
        method: 'PUT', token: managerToken,
      });
      expectStatus(response, 403, 'T14 gán super-admin bằng user-manager');
      assert.equal(response.data?.error?.code, 'PRIVILEGE_ESCALATION');
    });

    await t.test('GET /roles hỗ trợ tìm kiếm, phân trang và userCount', async () => {
      const response = await request('/roles?page=1&limit=10&sort=name', { token: adminToken });
      expectStatus(response, 200, 'GET /roles');
      assert.ok(Array.isArray(response.data.data));
      assert.equal(response.data.meta.page, 1);
      assert.ok(response.data.data.every((role) => Number.isInteger(role.userCount)));

      const search = await request('/roles?q=auditor', { token: adminToken });
      expectStatus(search, 200, 'GET /roles?q=auditor');
      assert.ok(search.data.data.some((role) => role.code === 'auditor'));
    });

    await t.test('Member không xem được role; thiếu token cũng bị chặn', async () => {
      const noToken = await request('/roles');
      expectStatus(noToken, 401, 'GET /roles không token');
      const memberResponse = await request('/roles', { token: memberToken });
      expectStatus(memberResponse, 403, 'GET /roles bằng member');
      assert.equal(memberResponse.data?.error?.code, 'FORBIDDEN');
    });

    await t.test('GET /permissions hỗ trợ lọc resource', async () => {
      const all = await request('/permissions', { token: adminToken });
      expectStatus(all, 200, 'GET /permissions');
      assert.equal(all.data.meta.totalItems, 10);

      const usersPermissions = await request('/permissions?resource=users', { token: adminToken });
      expectStatus(usersPermissions, 200, 'GET /permissions?resource=users');
      assert.ok(usersPermissions.data.data.length > 0);
      assert.ok(usersPermissions.data.data.every((permission) => permission.resource === 'users'));
      assert.deepEqual(
        usersPermissions.data.data.map((permission) => permission.code),
        [...usersPermissions.data.data.map((permission) => permission.code)].sort(),
      );
    });

    let roleCreateResponse;
    const roleCode = `api-test-role-${runId}`;
    await t.test('POST /roles tạo role và trả Location', async () => {
      roleCreateResponse = await request('/roles', {
        method: 'POST',
        token: adminToken,
        body: { code: roleCode, name: 'API Test Role', description: 'Vai trò phục vụ kiểm tra API.', permissions: ['users:read', 'roles:read'] },
      });
      expectStatus(roleCreateResponse, 201, 'POST /roles');
      testRoleId = roleCreateResponse.data?.id;
      assert.ok(testRoleId, 'Response tạo role thiếu id.');
      assert.ok(roleCreateResponse.headers.get('location'), 'Response tạo role thiếu Location.');
      assert.equal(roleCreateResponse.data.userCount, 0);
    });

    await t.test('POST /roles kiểm tra permission lạ và mã role trùng', async () => {
      const unknownPermission = await request('/roles', {
        method: 'POST',
        token: adminToken,
        body: { code: `bad-perm-${runId}`, name: 'Role sai quyền', permissions: ['users:fly'] },
      });
      expectStatus(unknownPermission, 400, 'POST role permission không tồn tại');
      assert.equal(unknownPermission.data?.error?.code, 'PERMISSION_NOT_FOUND');

      const duplicateCode = await request('/roles', {
        method: 'POST',
        token: adminToken,
        body: { code: 'data-reviewer', name: 'Role trùng', permissions: [] },
      });
      expectStatus(duplicateCode, 409, 'POST role code trùng');
      assert.equal(duplicateCode.data?.error?.code, 'ROLE_CODE_EXISTS');
    });

    await t.test('GET role và quyền của role trả đúng tài nguyên', async (t2) => {
      if (!testRoleId) return t2.skip('Bỏ qua vì POST /roles chưa tạo được role test.');
      const roleResponse = await request(`/roles/${testRoleId}`, { token: adminToken });
      expectStatus(roleResponse, 200, 'GET /roles/:id');
      assert.equal(roleResponse.data.code, roleCode);

      const permissionsResponse = await request(`/roles/${testRoleId}/permissions`, { token: adminToken });
      expectStatus(permissionsResponse, 200, 'GET /roles/:id/permissions');
      assert.deepEqual(
        permissionsResponse.data.data.map((permission) => permission.code),
        ['roles:read', 'users:read'],
      );
    });

    await t.test('PATCH role chỉ cập nhật name/description', async (t2) => {
      if (!testRoleId) return t2.skip('Bỏ qua vì POST /roles chưa tạo được role test.');
      const updated = await request(`/roles/${testRoleId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { name: 'API Test Role Updated', description: 'Mô tả đã cập nhật.' },
      });
      expectStatus(updated, 200, 'PATCH /roles/:id');
      assert.equal(updated.data.name, 'API Test Role Updated');
      assert.equal(updated.data.description, 'Mô tả đã cập nhật.');

      const forbiddenCode = await request(`/roles/${testRoleId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { code: 'changed-code' },
      });
      expectStatus(forbiddenCode, 400, 'PATCH role gửi code');
      assert.ok(forbiddenCode.data.error.details.some((item) => item.issue === 'FIELD_NOT_ALLOWED'));
    });

    await t.test('Chỉ super-admin được tạo role; user-manager không đủ quyền', async () => {
      const response = await request('/roles', {
        method: 'POST',
        token: managerToken,
        body: { code: `manager-role-${runId}`, name: 'Role do manager thử tạo', permissions: [] },
      });
      expectStatus(response, 403, 'POST /roles bằng user-manager');
      assert.equal(response.data?.error?.code, 'FORBIDDEN');
    });

    await t.test('Thay toàn bộ bộ quyền của custom role', async (t2) => {
      if (!testRoleId) return t2.skip('Bỏ qua vì POST /roles chưa tạo được role test.');
      const changed = await request(`/roles/${testRoleId}/permissions`, {
        method: 'PUT',
        token: adminToken,
        body: { permissions: ['users:read'] },
      });
      expectStatus(changed, 200, 'PUT /roles/:id/permissions');
      assert.deepEqual(changed.data.permissions, ['users:read']);

      const unknownPermission = await request(`/roles/${testRoleId}/permissions`, {
        method: 'PUT',
        token: adminToken,
        body: { permissions: ['users:fly'] },
      });
      expectStatus(unknownPermission, 400, 'PUT role quyền không tồn tại');
      assert.equal(unknownPermission.data?.error?.code, 'PERMISSION_NOT_FOUND');
    });

    await t.test('Không thể sửa hoặc xóa role hệ thống', async () => {
      const systemRoles = await request('/roles?q=member', { token: adminToken });
      expectStatus(systemRoles, 200, 'Tìm role member');
      const memberRoleId = systemRoles.data.data.find((role) => role.code === 'member')?.id;
      assert.ok(memberRoleId, 'Thiếu system role member trong seed.');
      const updateSystem = await request(`/roles/${memberRoleId}/permissions`, {
        method: 'PUT',
        token: adminToken,
        body: { permissions: [] },
      });
      expectStatus(updateSystem, 409, 'PUT permission cho system role');
      assert.equal(updateSystem.data?.error?.code, 'SYSTEM_ROLE_PROTECTED');

      const deleteSystem = await request(`/roles/${superAdminRoleId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      expectStatus(deleteSystem, 409, 'DELETE system role');
      assert.equal(deleteSystem.data?.error?.code, 'SYSTEM_ROLE_PROTECTED');
    });

    await t.test('Không xóa được role đang dùng; xóa được sau khi user bị xóa mềm', async (t2) => {
      if (!testRoleId) return t2.skip('Bỏ qua vì POST /roles chưa tạo được role test.');
      const createUser = await request('/users', {
        method: 'POST',
        token: adminToken,
        body: {
          email: `role-use-${runId}@example.com`,
          fullName: 'Role Use Test User',
          password: TEST_PASSWORD,
          roleIds: [testRoleId],
        },
      });
      expectStatus(createUser, 201, 'Tạo user dùng role test');
      roleUseUserId = createUser.data.id;

      const inUseRole = await request(`/roles/${testRoleId}`, { token: adminToken });
      expectStatus(inUseRole, 200, 'GET role đang dùng');
      assert.equal(inUseRole.data.userCount, 1);

      const blockedDelete = await request(`/roles/${testRoleId}`, { method: 'DELETE', token: adminToken });
      expectStatus(blockedDelete, 409, 'DELETE role đang dùng');
      assert.equal(blockedDelete.data?.error?.code, 'ROLE_IN_USE');

      const deleteUser = await request(`/users/${roleUseUserId}`, { method: 'DELETE', token: adminToken });
      expectStatus(deleteUser, 204, 'Xóa mềm user dùng role');
      roleUseUserId = null;

      const deleteRole = await request(`/roles/${testRoleId}`, { method: 'DELETE', token: adminToken });
      expectStatus(deleteRole, 204, 'DELETE custom role không còn người dùng');
      testRoleId = null;
    });

    await t.test('GET /permissions cần quyền permissions:read', async () => {
      const response = await request('/permissions', { token: memberToken });
      expectStatus(response, 403, 'GET /permissions bằng member');
      assert.equal(response.data?.error?.code, 'FORBIDDEN');
    });

    await t.test('T15 quyền bị thu hồi có hiệu lực ngay với JWT cũ', async () => {
      const remove = await request(`/users/${managerUserId}/roles/${managerRoleId}`, {
        method: 'DELETE', token: adminToken,
      });
      expectStatus(remove, 204, 'T15 thu hồi role user-manager');
      try {
        const staleTokenResponse = await request('/users', { token: managerToken });
        expectStatus(staleTokenResponse, 403, 'T15 gọi API bằng JWT cũ sau khi mất role');
        assert.equal(staleTokenResponse.data?.error?.code, 'FORBIDDEN');
      } finally {
        const restore = await request(`/users/${managerUserId}/roles/${managerRoleId}`, {
          method: 'PUT', token: adminToken,
        });
        expectStatus(restore, 204, 'Khôi phục role mẫu user-manager');
      }
    });

    await t.test('T23 header X-User-Role không thể giả mạo quyền', async () => {
      const response = await request('/users', {
        token: memberToken,
        headers: { 'X-User-Role': 'super-admin' },
      });
      expectStatus(response, 403, 'T23 member tự khai X-User-Role');
      assert.equal(response.data?.error?.code, 'FORBIDDEN');
    });

    await t.test('T24 JSON sai cú pháp trả 400 MALFORMED_JSON', async () => {
      const response = await request('/users', {
        method: 'POST',
        token: managerToken,
        rawBody: '{"email":',
        headers: { 'Content-Type': 'application/json' },
      });
      expectStatus(response, 400, 'T24 POST /users JSON hỏng');
      assert.equal(response.data?.error?.code, 'MALFORMED_JSON');
    });

    await t.test('User-manager không thể gán super-admin', async () => {
      const response = await request('/users', {
        method: 'POST',
        token: managerToken,
        body: {
          email: `escalation-${runId}@example.com`,
          fullName: 'Privilege Escalation Test',
          password: TEST_PASSWORD,
          roleIds: [superAdminRoleId],
        },
      });
      if (response.status === 201) unexpectedEscalationUserId = response.data?.id;
      expectStatus(response, 403, 'POST /users gán super-admin bằng user-manager');
      assert.equal(response.data?.error?.code, 'PRIVILEGE_ESCALATION');
    });

    await t.test('Không thể tự khóa, tự xóa hoặc tự gỡ super-admin', async () => {
      const lockResponse = await request(`/users/${admin.id}`, {
        method: 'PATCH', token: adminToken, body: { status: 'locked' },
      });
      expectStatus(lockResponse, 403, 'Tự khóa');
      assert.equal(lockResponse.data?.error?.code, 'SELF_ACTION_FORBIDDEN');

      const deleteResponse = await request(`/users/${admin.id}`, {
        method: 'DELETE', token: adminToken,
      });
      expectStatus(deleteResponse, 403, 'Tự xóa');
      assert.equal(deleteResponse.data?.error?.code, 'SELF_ACTION_FORBIDDEN');

      const removeRoleResponse = await request(`/users/${admin.id}/roles/${superAdminRoleId}`, {
        method: 'DELETE', token: adminToken,
      });
      expectStatus(removeRoleResponse, 403, 'Tự gỡ role');
      assert.equal(removeRoleResponse.data?.error?.code, 'SELF_ACTION_FORBIDDEN');
    });

    await t.test('ID sai định dạng trả 404, không phải 500', async () => {
      const response = await request('/users/not-an-object-id', { token: adminToken });
      expectStatus(response, 404, 'GET /users/:id ID sai');
      assert.equal(response.data?.error?.code, 'USER_NOT_FOUND');
    });

    await t.test('T17 xóa mềm user trả 204, chi tiết trả 404 và đăng nhập bị từ chối', async (t2) => {
      if (skipWithoutUser(t2, testUserId)) return;
      const deleteResponse = await request(`/users/${testUserId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      expectStatus(deleteResponse, 204, 'DELETE /users/:id');

      const afterDelete = await request(`/users/${testUserId}`, { token: adminToken });
      expectStatus(afterDelete, 404, 'GET user đã xóa mềm');
      assert.equal(afterDelete.data?.error?.code, 'USER_NOT_FOUND');
      const loginAfterDelete = await request('/auth/tokens', {
        method: 'POST',
        body: { grantType: 'password', email, password: TEST_PASSWORD },
      });
      expectStatus(loginAfterDelete, 401, 'T17 đăng nhập user đã xóa mềm');
      assert.equal(loginAfterDelete.data?.error?.code, 'INVALID_CREDENTIALS');
      testUserId = null;
    });
  } finally {
    // Nếu test dừng giữa chừng, dọn tài khoản do test tạo bằng xóa mềm.
    if (testUserId && adminToken) {
      try {
        await request(`/users/${testUserId}`, { method: 'DELETE', token: adminToken });
      } catch {
        // Giữ nguyên kết quả test ban đầu; lỗi dọn dẹp được xử lý riêng nếu xảy ra.
      }
    }
    if (unexpectedEscalationUserId && adminToken) {
      try {
        await request(`/users/${unexpectedEscalationUserId}`, { method: 'DELETE', token: adminToken });
      } catch {
        // Nếu test phát hiện leo thang, cố gắng xóa mềm tài khoản ngoài dự kiến.
      }
    }
    for (const userId of [roleUseUserId, roleEditorUserId]) {
      if (!userId || !adminToken) continue;
      try {
        await request(`/users/${userId}`, { method: 'DELETE', token: adminToken });
      } catch {
        // Cố gắng xóa mềm dữ liệu thử nếu test dừng giữa chừng.
      }
    }
    for (const roleId of [testRoleId, roleEditorRoleId]) {
      if (!roleId || !adminToken) continue;
      try {
        await request(`/roles/${roleId}`, { method: 'DELETE', token: adminToken });
      } catch {
        // Cố gắng dọn custom role nếu test dừng giữa chừng.
      }
    }
  }
});
