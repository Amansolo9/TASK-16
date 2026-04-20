import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  authHeaders,
  buildTestApp,
  createUser,
  dbQuery,
  ensureBaseRoles,
  login,
  resetDatabase
} from "./helpers/integration.js";

let app;

test.before(async () => {
  app = await buildTestApp();
});

test.beforeEach(async () => {
  await resetDatabase();
  await ensureBaseRoles();
});

test.after(async () => {
  await app.close();
});

test("first-admin bootstrap is token-protected and one-time", async () => {
  const missingToken = await app.inject({
    method: "POST",
    url: "/auth/bootstrap/first-facilities-admin",
    headers: { "content-type": "application/json" },
    payload: {
      username: "first-admin",
      displayName: "First Admin",
      mobile: "5559001000",
      password: "password123456",
      confirmPassword: "password123456"
    }
  });
  assert.equal(missingToken.statusCode, 400);

  const created = await app.inject({
    method: "POST",
    url: "/auth/bootstrap/first-facilities-admin",
    headers: { "content-type": "application/json", "x-bootstrap-token": "bootstrap-test-token" },
    payload: {
      username: "first-admin",
      displayName: "First Admin",
      mobile: "5559001000",
      password: "password123456",
      confirmPassword: "password123456"
    }
  });
  assert.equal(created.statusCode, 201);

  const repeat = await app.inject({
    method: "POST",
    url: "/auth/bootstrap/first-facilities-admin",
    headers: { "content-type": "application/json", "x-bootstrap-token": "bootstrap-test-token" },
    payload: {
      username: "first-admin-2",
      displayName: "First Admin 2",
      mobile: "5559002000",
      password: "password123456",
      confirmPassword: "password123456"
    }
  });
  assert.equal(repeat.statusCode, 409);
  assert.equal(repeat.json().error, "BOOTSTRAP_ALREADY_COMPLETED");
});

test("bootstrap endpoint rate-limits repeated token failures", async () => {
  for (let i = 0; i < 9; i += 1) {
    const attempt = await app.inject({
      method: "POST",
      url: "/auth/bootstrap/first-facilities-admin",
      headers: { "content-type": "application/json", "x-bootstrap-token": "wrong-token" },
      payload: {
        username: `failed-bootstrap-${i}`,
        displayName: `Failed Bootstrap ${i}`,
        mobile: `55591010${String(i).padStart(2, "0")}`,
        password: "password123456",
        confirmPassword: "password123456"
      }
    });
    if (i < 8) {
      assert.equal(attempt.statusCode, 403);
    } else {
      assert.equal(attempt.statusCode, 429);
      assert.equal(attempt.json().error, "BOOTSTRAP_RATE_LIMITED");
    }
  }
});

test("pending-user approve/reject enforces RBAC and validation", async () => {
  await createUser({ username: "approval-admin", displayName: "Approval Admin", roles: ["facilities_admin"] });
  await createUser({ username: "approval-user", displayName: "Approval User", roles: ["participant"] });
  const pendingA = await createUser({ username: "pending-a", displayName: "Pending A", roles: [], accountStatus: "pending" });
  const pendingB = await createUser({ username: "pending-b", displayName: "Pending B", roles: [], accountStatus: "pending" });

  const admin = await login(app, { username: "approval-admin", password: "password123456" });
  const regular = await login(app, { username: "approval-user", password: "password123456" });

  const forbiddenList = await app.inject({ method: "GET", url: "/auth/admin/pending-users", headers: authHeaders(regular.cookie) });
  assert.equal(forbiddenList.statusCode, 403);

  const pendingList = await app.inject({ method: "GET", url: "/auth/admin/pending-users", headers: authHeaders(admin.cookie) });
  assert.equal(pendingList.statusCode, 200);
  assert.ok(pendingList.json().items.some((item) => item.id === pendingA));

  const invalidId = await app.inject({
    method: "POST",
    url: "/auth/admin/pending-users/not-a-uuid/approve",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { roles: ["participant"] }
  });
  assert.equal(invalidId.statusCode, 400);

  const invalidRole = await app.inject({
    method: "POST",
    url: `/auth/admin/pending-users/${pendingA}/approve`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { roles: ["unknown_role"] }
  });
  assert.equal(invalidRole.statusCode, 400);

  const approved = await app.inject({
    method: "POST",
    url: `/auth/admin/pending-users/${pendingA}/approve`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { roles: ["participant"] }
  });
  assert.equal(approved.statusCode, 200);

  const approvedDb = await dbQuery("SELECT account_status FROM users WHERE id = $1", [pendingA]);
  assert.equal(approvedDb.rows[0].account_status, "active");

  const rejected = await app.inject({
    method: "POST",
    url: `/auth/admin/pending-users/${pendingB}/reject`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { reason: "Incomplete profile" }
  });
  assert.equal(rejected.statusCode, 200);

  const rejectedDb = await dbQuery("SELECT account_status, rejection_reason FROM users WHERE id = $1", [pendingB]);
  assert.equal(rejectedDb.rows[0].account_status, "rejected");
  assert.equal(rejectedDb.rows[0].rejection_reason, "Incomplete profile");
});

test("search admin CRUD handles synonyms and dictionary paths", async () => {
  await createUser({ username: "search-admin", displayName: "Search Admin", roles: ["facilities_admin"] });
  await createUser({ username: "search-user", displayName: "Search User", roles: ["participant"] });

  const admin = await login(app, { username: "search-admin", password: "password123456" });
  const user = await login(app, { username: "search-user", password: "password123456" });

  const forbidden = await app.inject({ method: "GET", url: "/search/admin/synonyms", headers: authHeaders(user.cookie) });
  assert.equal(forbidden.statusCode, 403);

  const created = await app.inject({
    method: "POST",
    url: "/search/admin/synonyms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "robotics", synonymTerm: "automation" }
  });
  assert.equal(created.statusCode, 200);

  const duplicate = await app.inject({
    method: "POST",
    url: "/search/admin/synonyms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "robotics", synonymTerm: "automation" }
  });
  assert.equal(duplicate.statusCode, 409);

  const invalidDelete = await app.inject({
    method: "DELETE",
    url: "/search/admin/synonyms/not-a-uuid",
    headers: authHeaders(admin.cookie)
  });
  assert.equal(invalidDelete.statusCode, 400);

  const deleted = await app.inject({
    method: "DELETE",
    url: `/search/admin/synonyms/${created.json().item.id}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(deleted.statusCode, 200);

  const unauthDictionary = await app.inject({
    method: "GET",
    url: "/search/admin/dictionary-terms"
  });
  assert.equal(unauthDictionary.statusCode, 401);

  const forbiddenDictionary = await app.inject({
    method: "GET",
    url: "/search/admin/dictionary-terms",
    headers: authHeaders(user.cookie)
  });
  assert.equal(forbiddenDictionary.statusCode, 403);

  const invalidDictionary = await app.inject({
    method: "POST",
    url: "/search/admin/dictionary-terms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "" }
  });
  assert.equal(invalidDictionary.statusCode, 400);

  const createdDictionary = await app.inject({
    method: "POST",
    url: "/search/admin/dictionary-terms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "continuum" }
  });
  assert.equal(createdDictionary.statusCode, 200);

  const duplicateDictionary = await app.inject({
    method: "POST",
    url: "/search/admin/dictionary-terms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "continuum" }
  });
  assert.equal(duplicateDictionary.statusCode, 409);

  const missingDictionaryUpdate = await app.inject({
    method: "PUT",
    url: "/search/admin/dictionary-terms/11111111-1111-1111-1111-111111111111",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "continuum-updated" }
  });
  assert.equal(missingDictionaryUpdate.statusCode, 404);

  const updateDictionary = await app.inject({
    method: "PUT",
    url: `/search/admin/dictionary-terms/${createdDictionary.json().item.id}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "continuum-updated" }
  });
  assert.equal(updateDictionary.statusCode, 200);

  const deleteDictionary = await app.inject({
    method: "DELETE",
    url: `/search/admin/dictionary-terms/${createdDictionary.json().item.id}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(deleteDictionary.statusCode, 200);
});

test("search admin sensitive term CRUD requires admin role", async () => {
  await createUser({ username: "sensitive-admin", displayName: "Sensitive Admin", roles: ["facilities_admin"] });
  await createUser({ username: "sensitive-user", displayName: "Sensitive User", roles: ["participant"] });

  const admin = await login(app, { username: "sensitive-admin", password: "password123456" });
  const user = await login(app, { username: "sensitive-user", password: "password123456" });

  const forbidden = await app.inject({ method: "GET", url: "/search/admin/sensitive-terms", headers: authHeaders(user.cookie) });
  assert.equal(forbidden.statusCode, 403);

  const created = await app.inject({
    method: "POST",
    url: "/search/admin/sensitive-terms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "abusive", matchMode: "contains", severity: "high", isActive: true }
  });
  assert.equal(created.statusCode, 200);

  const updated = await app.inject({
    method: "PUT",
    url: `/search/admin/sensitive-terms/${created.json().item.id}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { term: "abusive", matchMode: "exact", severity: "medium", isActive: false }
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().item.match_mode, "exact");

  const removed = await app.inject({
    method: "DELETE",
    url: `/search/admin/sensitive-terms/${created.json().item.id}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(removed.statusCode, 200);
});

test("facilities admin can create class and session", async () => {
  await createUser({ username: "schedule-admin", displayName: "Schedule Admin", roles: ["facilities_admin"] });
  const admin = await login(app, { username: "schedule-admin", password: "password123456" });

  const classCreate = await app.inject({
    method: "POST",
    url: "/facilities/classes",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      code: "CLS-BOOT-1",
      title: "Bootstrap Class",
      description: "Created by test",
      buildingCode: "BLD-X",
      registrationOpenAt: new Date(Date.now() - 60_000).toISOString(),
      registrationCloseAt: new Date(Date.now() + 3_600_000).toISOString()
    }
  });
  assert.equal(classCreate.statusCode, 201);

  const sessionCreate = await app.inject({
    method: "POST",
    url: "/facilities/sessions",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      classId: classCreate.json().classItem.id,
      startsAt: new Date(Date.now() + 7_200_000).toISOString(),
      endsAt: new Date(Date.now() + 10_800_000).toISOString(),
      seatQuota: 25
    }
  });
  assert.equal(sessionCreate.statusCode, 201);
  assert.equal(sessionCreate.json().session.class_id, classCreate.json().classItem.id);
});

test("asset upload avoids cross-user dedupe existence signaling", async () => {
  const ownerA = await createUser({ username: "asset-owner-a", displayName: "Asset Owner A", roles: ["participant"] });
  await createUser({ username: "asset-owner-b", displayName: "Asset Owner B", roles: ["participant"] });

  const content = Buffer.from("same-content", "utf8");
  const sha = crypto.createHash("sha256").update(content).digest("hex");
  await dbQuery(
    `INSERT INTO assets(owner_id, storage_path, original_name, mime_type, sha256, size_bytes, copyright_notice, license_text, processing_status, publish_status)
     VALUES ($1, 'original/preexisting.bin', 'preexisting.bin', 'application/octet-stream', $2, $3, 'copyright', 'license', 'ready', 'draft')`,
    [ownerA, sha, content.length]
  );

  const a = await login(app, { username: "asset-owner-a", password: "password123456" });
  const b = await login(app, { username: "asset-owner-b", password: "password123456" });

  const sameOwner = await app.inject({
    method: "POST",
    url: "/assets/upload-metadata",
    headers: { ...authHeaders(a.cookie), "content-type": "application/json" },
    payload: {
      fileName: "same.bin",
      mimeType: "application/octet-stream",
      contentBase64: content.toString("base64"),
      copyrightNotice: "copyright",
      licenseText: "license"
    }
  });
  assert.equal(sameOwner.statusCode, 200);
  assert.equal(sameOwner.json().accepted, true);
  assert.equal(Object.hasOwn(sameOwner.json(), "deduplicated"), false);
  assert.equal(Object.hasOwn(sameOwner.json(), "assetId"), false);

  const foreignOwner = await app.inject({
    method: "POST",
    url: "/assets/upload-metadata",
    headers: { ...authHeaders(b.cookie), "content-type": "application/json" },
    payload: {
      fileName: "same.bin",
      mimeType: "application/octet-stream",
      contentBase64: content.toString("base64"),
      copyrightNotice: "copyright",
      licenseText: "license"
    }
  });
  assert.equal(foreignOwner.statusCode, 200);
  assert.equal(foreignOwner.json().accepted, true);
  assert.equal(Object.hasOwn(foreignOwner.json(), "assetId"), false);
  assert.equal(Object.hasOwn(foreignOwner.json(), "originalUrl"), false);

  const invalidMetadata = await app.inject({
    method: "POST",
    url: "/assets/upload-metadata",
    headers: { ...authHeaders(a.cookie), "content-type": "application/json" },
    payload: {
      fileName: "bad.bin",
      mimeType: "application/octet-stream",
      contentBase64: content.toString("base64"),
      copyrightNotice: "copyright"
    }
  });
  assert.equal(invalidMetadata.statusCode, 400);
});
