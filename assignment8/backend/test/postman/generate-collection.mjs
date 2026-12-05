import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = path.dirname(fileURLToPath(import.meta.url));
const root = "{{baseUrl}}";
const authHeader = (token) => [{ key: "Authorization", value: `Bearer {{${token}}}` }];
const jsonHeader = { key: "Content-Type", value: "application/json" };
const jsonBody = (body) => ({ mode: "raw", raw: JSON.stringify(body, null, 2), options: { raw: { language: "json" } } });
const assertion = (status, code, extra = "") => `pm.test("HTTP ${status}", () => pm.response.to.have.status(${status}));\n${code ? `pm.test("error code ${code}", () => pm.expect(pm.response.json().error.code).to.eql("${code}"));\n` : ""}${extra}`;
const req = (name, method, path, token, status, code, body, extra = "", pre = "") => {
  const headers = [...(token ? authHeader(token) : []), ...(body !== undefined ? [jsonHeader] : [])];
  return {
    name,
    request: { method, header: headers, ...(body !== undefined ? { body: typeof body === "string" ? { mode: "raw", raw: body, options: { raw: { language: "json" } } } : jsonBody(body) } : {}), url: `${root}${path}` },
    event: [
      ...(pre ? [{ listen: "prerequest", script: { type: "text/javascript", exec: pre.split("\n") } }] : []),
      { listen: "test", script: { type: "text/javascript", exec: assertion(status, code, extra).split("\n") } },
    ],
  };
};

const setup = [
  req("Sign in super-admin", "POST", "/auth/tokens", null, 200, null, { grantType: "password", email: "{{ADMIN_EMAIL}}", password: "{{ADMIN_PASSWORD}}" }, 'pm.environment.set("adminToken", pm.response.json().accessToken);'),
  req("Sign in user-manager", "POST", "/auth/tokens", null, 200, null, { grantType: "password", email: "user.manager@example.com", password: "{{SEED_DEMO_PASSWORD}}" }, 'pm.environment.set("managerToken", pm.response.json().accessToken);'),
  req("Sign in auditor", "POST", "/auth/tokens", null, 200, null, { grantType: "password", email: "auditor@example.com", password: "{{SEED_DEMO_PASSWORD}}" }, 'pm.environment.set("auditorToken", pm.response.json().accessToken);'),
  req("Sign in member", "POST", "/auth/tokens", null, 200, null, { grantType: "password", email: "member@example.com", password: "{{SEED_DEMO_PASSWORD}}" }, 'pm.environment.set("memberToken", pm.response.json().accessToken);'),
  req("Load admin identity", "GET", "/me", "adminToken", 200, null, undefined, 'const me = pm.response.json();\npm.environment.set("adminUserId", me.id);\npm.environment.set("superAdminRoleId", me.roles.find((role) => role.code === "super-admin").id);'),
  req("Load manager identity", "GET", "/me", "managerToken", 200, null, undefined, 'const me = pm.response.json();\npm.environment.set("managerUserId", me.id);\npm.environment.set("managerRoleId", me.roles.find((role) => role.code === "user-manager").id);'),
  req("Load seeded role IDs", "GET", "/roles?limit=100", "adminToken", 200, null, undefined, 'const roles = pm.response.json().data;\nfor (const code of ["member", "auditor", "data-reviewer"]) { const role = roles.find((item) => item.code === code); if (role) pm.environment.set(`${code.replace("-", "") }RoleId`, role.id); }\npm.environment.set("memberRoleId", roles.find((role) => role.code === "member").id);\npm.environment.set("auditorRoleId", roles.find((role) => role.code === "auditor").id);\npm.environment.set("dataReviewerRoleId", roles.find((role) => role.code === "data-reviewer").id);'),
];

const items = [
  req("T01 No token is rejected", "GET", "/users", null, 401, "UNAUTHENTICATED"),
  req("T02 Member cannot list users", "GET", "/users", "memberToken", 403, "FORBIDDEN"),
  req("T03 Auditor pagination and sort", "GET", "/users?page=2&limit=3&sort=fullName", "auditorToken", 200, null, 'const body = pm.response.json();\npm.test("pagination metadata is present", () => { pm.expect(body.meta.page).to.eql(2); pm.expect(body.meta.limit).to.eql(3); pm.expect(body.meta.totalPages).to.be.a("number"); });\nconst names = body.data.map((user) => user.fullName);\npm.test("users are sorted by fullName", () => pm.expect(names).to.eql([...names].sort()));'),
  req("T04 Auditor search and active filter", "GET", "/users?q=nguyen&status=active", "auditorToken", 200, null, 'pm.test("all returned users match the active filter and search", () => pm.expect(pm.response.json().data.every((user) => user.status === "active" && `${user.fullName} ${user.email}`.toLowerCase().includes("nguyen")).to.be.true);'),
  req("T05 Invalid query is rejected", "GET", "/users?limit=500", "auditorToken", 400, "INVALID_QUERY_PARAMETER"),
  req("T06 Create test user", "POST", "/users", "managerToken", 201, null, { email: "{{testEmail}}", fullName: "Postman Test User", phone: "+84912345678", password: "{{TEST_PASSWORD}}" }, 'pm.environment.set("testUserId", pm.response.json().id);\npm.test("Location header is present", () => pm.expect(pm.response.headers.get("Location")).to.be.ok);\npm.test("passwordHash is not returned", () => pm.expect(pm.response.json()).not.to.have.property("passwordHash"));', 'pm.environment.set("testEmail", `postman-${Date.now()}@example.com`);\npm.environment.set("TEST_PASSWORD", "Postman@2026");'),
  req("T07 Duplicate email is rejected", "POST", "/users", "managerToken", 409, "EMAIL_ALREADY_EXISTS", { email: "{{testEmail}}", fullName: "Duplicate User", password: "Postman@2026" }),
  req("T08 Weak password is rejected", "POST", "/users", "managerToken", 400, "VALIDATION_ERROR", { email: "weak-{{testEmail}}", fullName: "Weak Password", password: "123" }),
  req("T09 Manager cannot grant super-admin", "POST", "/users", "managerToken", 403, "PRIVILEGE_ESCALATION", { email: "escalation-{{testEmail}}", fullName: "Escalation Test", password: "Postman@2026", roleIds: ["{{superAdminRoleId}}"] }),
  req("T10 Partial user update preserves other fields", "PATCH", "/users/{{testUserId}}", "managerToken", 200, null, { phone: "+84911222333" }, 'pm.test("email is unchanged", () => pm.expect(pm.response.json().email).to.eql(pm.environment.get("testEmail")));'),
  req("T11 PATCH roles is rejected", "PATCH", "/users/{{testUserId}}", "managerToken", 400, "VALIDATION_ERROR", { roles: [] }, 'pm.test("roles field is disallowed", () => pm.expect(pm.response.json().error.details.some((item) => item.issue === "FIELD_NOT_ALLOWED")).to.be.true);'),
  req("T12 Manager cannot lock self", "PATCH", "/users/{{managerUserId}}", "managerToken", 403, "SELF_ACTION_FORBIDDEN", { status: "locked" }),
  req("T13 Assigning auditor twice is idempotent", "PUT", "/users/{{testUserId}}/roles/{{auditorRoleId}}", "managerToken", 204, null, undefined, 'const base = pm.variables.get("baseUrl");\nconst userId = pm.environment.get("testUserId");\nconst roleId = pm.environment.get("auditorRoleId");\npm.sendRequest({ url: `${base}/users/${userId}/roles/${roleId}`, method: "PUT", header: { Authorization: `Bearer ${pm.environment.get("managerToken")}` } }, (err, res) => { pm.test("second assignment returns 204", () => { pm.expect(err).to.eql(null); pm.expect(res.code).to.eql(204); }); pm.sendRequest({ url: `${base}/users/${userId}/roles`, method: "GET", header: { Authorization: `Bearer ${pm.environment.get("managerToken")}` } }, (readError, readResponse) => pm.test("auditor role is not duplicated", () => { pm.expect(readError).to.eql(null); pm.expect(readResponse.json().data.filter((role) => role.code === "auditor")).to.have.length(1); })); });'),
  req("T14 Manager cannot grant super-admin role", "PUT", "/users/{{testUserId}}/roles/{{superAdminRoleId}}", "managerToken", 403, "PRIVILEGE_ESCALATION"),
  req("T15 Revoked role invalidates the old JWT, then restores the seed user", "DELETE", "/users/{{managerUserId}}/roles/{{managerRoleId}}", "adminToken", 204, null, undefined, 'const base = pm.variables.get("baseUrl");\npm.sendRequest({ url: `${base}/users`, method: "GET", header: { Authorization: `Bearer ${pm.environment.get("managerToken")}` } }, (err, res) => { pm.test("old manager JWT loses access immediately", () => { pm.expect(err).to.eql(null); pm.expect(res.code).to.eql(403); }); pm.sendRequest({ url: `${base}/users/${pm.environment.get("managerUserId")}/roles/${pm.environment.get("managerRoleId")}`, method: "PUT", header: { Authorization: `Bearer ${pm.environment.get("adminToken")}` } }, (restoreError, restoreResponse) => pm.test("restore user-manager seed role", () => { pm.expect(restoreError).to.eql(null); pm.expect(restoreResponse.code).to.eql(204); })); });'),
  req("T16 Member cannot delete user", "DELETE", "/users/{{testUserId}}", "memberToken", 403, "FORBIDDEN"),
  req("T17 Super-admin soft deletes test user", "DELETE", "/users/{{testUserId}}", "adminToken", 204, null, undefined, 'if (pm.response.code === 204) pm.environment.unset("testUserId");'),
  req("T18 Malformed user ID returns 404", "GET", "/users/not-an-object-id", "adminToken", 404, "USER_NOT_FOUND"),
  req("T19 Duplicate role code is rejected", "POST", "/roles", "adminToken", 409, "ROLE_CODE_EXISTS", { code: "data-reviewer", name: "Duplicate Role", permissions: [] }),
  req("T20 System role permissions are protected", "PUT", "/roles/{{memberRoleId}}/permissions", "adminToken", 409, "SYSTEM_ROLE_PROTECTED", { permissions: [] }),
  req("T21 Role in use cannot be deleted", "POST", "/roles", "adminToken", 201, null, { code: "{{roleUseCode}}", name: "Postman Role In Use", permissions: ["users:read"] }, 'const roleId = pm.response.json().id;\nconst base = pm.variables.get("baseUrl");\nconst admin = pm.environment.get("adminToken");\nconst userBody = { email: pm.environment.get("roleUseEmail"), fullName: "Role Use Test", password: "Postman@2026", roleIds: [roleId] };\npm.sendRequest({ url: `${base}/users`, method: "POST", header: { Authorization: `Bearer ${admin}`, "Content-Type": "application/json" }, body: { mode: "raw", raw: JSON.stringify(userBody) } }, (createError, createResponse) => { pm.test("create user with custom role", () => { pm.expect(createError).to.eql(null); pm.expect(createResponse.code).to.eql(201); }); const userId = createResponse.json().id; pm.sendRequest({ url: `${base}/roles/${roleId}`, method: "DELETE", header: { Authorization: `Bearer ${admin}` } }, (deleteError, deleteResponse) => { pm.test("role in use is blocked", () => { pm.expect(deleteError).to.eql(null); pm.expect(deleteResponse.code).to.eql(409); pm.expect(deleteResponse.json().error.code).to.eql("ROLE_IN_USE"); }); pm.sendRequest({ url: `${base}/users/${userId}/roles/${roleId}`, method: "DELETE", header: { Authorization: `Bearer ${admin}` } }, () => pm.sendRequest({ url: `${base}/users/${userId}`, method: "DELETE", header: { Authorization: `Bearer ${admin}` } }, () => pm.sendRequest({ url: `${base}/roles/${roleId}`, method: "DELETE", header: { Authorization: `Bearer ${admin}` } }))); }); });', 'pm.environment.set("roleUseCode", `postman-role-${Date.now()}`);\npm.environment.set("roleUseEmail", `postman-role-${Date.now()}@example.com`);'),
  req("T22 Unknown permission is rejected", "PUT", "/roles/{{dataReviewerRoleId}}/permissions", "adminToken", 400, "PERMISSION_NOT_FOUND", { permissions: ["users:fly"] }),
  req("T23 Client role header cannot grant permissions", "GET", "/users", "memberToken", 403, "FORBIDDEN", undefined, "", ""),
  req("T24 Malformed JSON is rejected", "POST", "/users", "managerToken", 400, "MALFORMED_JSON", '{"email":'),
];

// T23 deliberately adds a forged role header while retaining the member JWT.
items[22].request.header.push({ key: "X-User-Role", value: "super-admin" });

const collection = {
  info: {
    name: "Assignment 8 - RBAC API T01-T24",
    description: "Chạy lần lượt Setup rồi T01-T24. Tạo Postman Environment với baseUrl, ADMIN_EMAIL, ADMIN_PASSWORD và SEED_DEMO_PASSWORD. Token và ID được lấy tự động trong bước Setup; không export giá trị môi trường có chứa secret.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item: [{ name: "00 Setup - login and seed IDs", item: setup }, ...items],
  variable: [
    { key: "baseUrl", value: "http://localhost:3001/api/v1", type: "string" },
    ...["ADMIN_EMAIL", "ADMIN_PASSWORD", "SEED_DEMO_PASSWORD", "adminToken", "managerToken", "auditorToken", "memberToken", "adminUserId", "managerUserId", "managerRoleId", "superAdminRoleId", "memberRoleId", "auditorRoleId", "dataReviewerRoleId", "testEmail", "testUserId", "TEST_PASSWORD", "roleUseCode", "roleUseEmail"].map((key) => ({ key, value: "", type: "string" })),
  ],
};

await writeFile(path.join(directory, "Assignment8-RBAC-T01-T24.postman_collection.json"), `${JSON.stringify(collection, null, 2)}\n`, "utf8");
console.log("Wrote Assignment8-RBAC-T01-T24.postman_collection.json");
