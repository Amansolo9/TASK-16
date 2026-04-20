import test from "node:test";
import assert from "node:assert/strict";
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

const STATE_CHANGING_REQUESTS = [
  { method: "POST", url: "/community/posts", payload: { body: "hi" } },
  { method: "POST", url: "/community/comments", payload: { postId: "00000000-0000-0000-0000-000000000000", body: "hi" } },
  { method: "POST", url: "/facilities/rooms", payload: { buildingCode: "X", floorCode: "1", roomCode: "A", capacity: 10 } },
  { method: "POST", url: "/registration/teams", payload: { name: "X" } },
  { method: "DELETE", url: "/registration/teams/00000000-0000-0000-0000-000000000000/invites/00000000-0000-0000-0000-000000000000" },
  { method: "PUT", url: "/search/admin/synonyms/00000000-0000-0000-0000-000000000000", payload: { sourceTerm: "a", synonymTerm: "b" } }
];

test("all state-changing routes reject requests with missing origin", async () => {
  await createUser({ username: "csrf-neg", displayName: "CSRF Neg", roles: ["participant", "facilities_admin"] });
  const { cookie } = await login(app, { username: "csrf-neg", password: "password123456" });

  for (const req of STATE_CHANGING_REQUESTS) {
    const res = await app.inject({
      method: req.method,
      url: req.url,
      headers: { cookie, "content-type": "application/json" },
      payload: req.payload
    });
    assert.equal(res.statusCode, 403, `${req.method} ${req.url} should reject missing origin`);
    assert.equal(res.json().error, "CSRF_ORIGIN_REQUIRED");
  }
});

test("all state-changing routes reject requests with disallowed origin", async () => {
  await createUser({ username: "csrf-bad-origin", displayName: "CSRF Bad", roles: ["participant", "facilities_admin"] });
  const { cookie } = await login(app, { username: "csrf-bad-origin", password: "password123456" });

  for (const req of STATE_CHANGING_REQUESTS) {
    const res = await app.inject({
      method: req.method,
      url: req.url,
      headers: {
        cookie,
        origin: "http://evil.local",
        "content-type": "application/json"
      },
      payload: req.payload
    });
    assert.equal(res.statusCode, 403, `${req.method} ${req.url} should reject disallowed origin`);
    assert.equal(res.json().error, "ORIGIN_NOT_ALLOWED");
  }
});

test("requireRoles guard returns 401 when unauthenticated and 403 when under-privileged", async () => {
  await createUser({ username: "role-user", displayName: "Role User", roles: ["participant"] });
  const { cookie } = await login(app, { username: "role-user", password: "password123456" });

  const unauth = await app.inject({
    method: "GET",
    url: "/search/admin/synonyms",
    headers: { origin: "http://localhost:5173" }
  });
  assert.equal(unauth.statusCode, 401);

  const underPriv = await app.inject({
    method: "GET",
    url: "/search/admin/synonyms",
    headers: authHeaders(cookie)
  });
  assert.equal(underPriv.statusCode, 403);
  assert.equal(underPriv.json().error, "FORBIDDEN");
});

test("session invalidated mid-flight results in SESSION_EXPIRED_OR_REVOKED across state changes", async () => {
  await createUser({ username: "revoked-mid", displayName: "Revoked Mid", roles: ["participant"] });
  const { cookie } = await login(app, { username: "revoked-mid", password: "password123456" });
  const sid = cookie.split("=")[1];

  await dbQuery("UPDATE user_sessions SET revoked_at = now() WHERE id = $1", [sid]);

  const res = await app.inject({
    method: "POST",
    url: "/community/posts",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { body: "hello" }
  });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "SESSION_EXPIRED_OR_REVOKED");
});

test("account lock triggers auth denial while lock window is active", async () => {
  await createUser({ username: "locked-u", displayName: "Locked", roles: ["participant"] });
  const { cookie } = await login(app, { username: "locked-u", password: "password123456" });

  await dbQuery(
    "UPDATE users SET is_locked = true, lock_until = now() + interval '5 minutes' WHERE username = 'locked-u'"
  );

  const res = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: authHeaders(cookie)
  });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "SESSION_EXPIRED_OR_REVOKED");
});

test("blacklisted users cannot use an existing session", async () => {
  await createUser({ username: "blk-u", displayName: "Blacklisted", roles: ["participant"] });
  const { cookie } = await login(app, { username: "blk-u", password: "password123456" });

  await dbQuery("UPDATE users SET is_blacklisted = true WHERE username = 'blk-u'");

  const res = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: authHeaders(cookie)
  });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "SESSION_EXPIRED_OR_REVOKED");
});

test("invalid cookie format returns INVALID_SESSION without 500", async () => {
  const res = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: { origin: "http://localhost:5173", cookie: "continuum_sid=not-a-uuid-at-all" }
  });
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "INVALID_SESSION");
});

test("login lockout triggers after 5 failed attempts", async () => {
  await createUser({ username: "lockout-u", displayName: "Lockout", roles: ["participant"] });

  for (let i = 0; i < 5; i += 1) {
    const res = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      payload: { username: "lockout-u", password: "wrong-password" }
    });
    assert.ok([401, 403, 423].includes(res.statusCode), `attempt ${i + 1} status ${res.statusCode}`);
  }

  const locked = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "lockout-u", password: "password123456" }
  });
  assert.ok([401, 403, 423, 429].includes(locked.statusCode), `locked status ${locked.statusCode}`);
});

test("pre-login cross-origin logout attempts are rejected before touching the session store", async () => {
  await createUser({ username: "pre-logout", displayName: "Pre", roles: ["participant"] });
  const { cookie } = await login(app, { username: "pre-logout", password: "password123456" });

  const res = await app.inject({
    method: "POST",
    url: "/auth/logout",
    headers: { cookie, origin: "http://evil.local", "content-type": "application/json" },
    payload: {}
  });
  assert.equal(res.statusCode, 403);

  const sessionStillValid = await dbQuery(
    "SELECT revoked_at FROM user_sessions WHERE id = $1",
    [cookie.split("=")[1]]
  );
  assert.equal(sessionStillValid.rows[0].revoked_at, null);
});

test("GET requests bypass CSRF origin requirement as expected", async () => {
  await createUser({ username: "get-no-origin", displayName: "Get", roles: ["participant"] });
  const { cookie } = await login(app, { username: "get-no-origin", password: "password123456" });

  const res = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: { cookie }
  });
  assert.equal(res.statusCode, 200);
});
