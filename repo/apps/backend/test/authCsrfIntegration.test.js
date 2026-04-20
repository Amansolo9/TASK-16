import test from "node:test";
import assert from "node:assert/strict";
import {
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

test("state-changing routes reject missing or disallowed origin", async () => {
  await createUser({ username: "csrf-user", displayName: "Csrf User", roles: ["participant"] });

  const missingOrigin = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { "content-type": "application/json" },
    payload: { username: "csrf-user", password: "password123456" }
  });
  assert.equal(missingOrigin.statusCode, 403);
  assert.equal(missingOrigin.json().error, "CSRF_ORIGIN_REQUIRED");

  const disallowedOrigin = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://evil.local", "content-type": "application/json" },
    payload: { username: "csrf-user", password: "password123456" }
  });
  assert.equal(disallowedOrigin.statusCode, 403);
  assert.equal(disallowedOrigin.json().error, "ORIGIN_NOT_ALLOWED");
});

test("allowlisted referer works without origin and disallowed referer is blocked", async () => {
  await createUser({ username: "referer-user", displayName: "Referer User", roles: ["participant"] });

  const allowlistedReferer = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: {
      referer: "http://localhost:5173/login",
      "content-type": "application/json"
    },
    payload: { username: "referer-user", password: "password123456" }
  });
  assert.equal(allowlistedReferer.statusCode, 200);

  const disallowedReferer = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: {
      referer: "http://evil.local/login",
      "content-type": "application/json"
    },
    payload: { username: "referer-user", password: "password123456" }
  });
  assert.equal(disallowedReferer.statusCode, 403);
  assert.equal(disallowedReferer.json().error, "ORIGIN_NOT_ALLOWED");
});

test("auth guard returns expected errors for missing and invalid session cookies", async () => {
  await createUser({ username: "session-user", displayName: "Session User", roles: ["participant"] });

  const missingCookie = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: { origin: "http://localhost:5173" }
  });
  assert.equal(missingCookie.statusCode, 401);
  assert.equal(missingCookie.json().error, "UNAUTHENTICATED");

  const invalidCookie = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: {
      origin: "http://localhost:5173",
      cookie: "continuum_sid=invalid-session-id"
    }
  });
  assert.equal(invalidCookie.statusCode, 401);
  assert.equal(invalidCookie.json().error, "INVALID_SESSION");
});

test("expired and revoked sessions return SESSION_EXPIRED_OR_REVOKED", async () => {
  await createUser({ username: "exp-user", displayName: "Expired User", roles: ["participant"] });

  const signedIn = await login(app, { username: "exp-user", password: "password123456" });
  assert.equal(signedIn.res.statusCode, 200);

  await dbQuery(
    `UPDATE user_sessions
     SET idle_expires_at = now() - interval '1 minute'
     WHERE user_id = (SELECT id FROM users WHERE username = 'exp-user')
       AND revoked_at IS NULL`
  );

  const expired = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: { origin: "http://localhost:5173", cookie: signedIn.cookie }
  });
  assert.equal(expired.statusCode, 401);
  assert.equal(expired.json().error, "SESSION_EXPIRED_OR_REVOKED");

  const signedInAgain = await login(app, { username: "exp-user", password: "password123456" });
  assert.equal(signedInAgain.res.statusCode, 200);

  await dbQuery(
    `UPDATE user_sessions
     SET revoked_at = now()
     WHERE user_id = (SELECT id FROM users WHERE username = 'exp-user')
       AND id = $1`,
    [signedInAgain.cookie.split("=")[1]]
  );

  const revoked = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: { origin: "http://localhost:5173", cookie: signedInAgain.cookie }
  });
  assert.equal(revoked.statusCode, 401);
  assert.equal(revoked.json().error, "SESSION_EXPIRED_OR_REVOKED");
});

test("login blocks pending, rejected, and disabled account statuses", async () => {
  await createUser({ username: "pending-u", displayName: "Pending User", accountStatus: "pending" });
  await createUser({ username: "rejected-u", displayName: "Rejected User", accountStatus: "rejected" });
  await createUser({ username: "disabled-u", displayName: "Disabled User", accountStatus: "disabled" });

  const pending = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "pending-u", password: "password123456" }
  });
  assert.equal(pending.statusCode, 403);
  assert.equal(pending.json().error, "ACCOUNT_PENDING_APPROVAL");

  const rejected = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "rejected-u", password: "password123456" }
  });
  assert.equal(rejected.statusCode, 403);
  assert.equal(rejected.json().error, "ACCOUNT_REJECTED");

  const disabled = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "disabled-u", password: "password123456" }
  });
  assert.equal(disabled.statusCode, 403);
  assert.equal(disabled.json().error, "ACCOUNT_DISABLED");
});

test("logout and logout-all enforce origin and session validity", async () => {
  await createUser({ username: "logout-user", displayName: "Logout User", roles: ["participant"] });
  const signedIn = await login(app, { username: "logout-user", password: "password123456" });
  assert.equal(signedIn.res.statusCode, 200);

  const logoutNoOrigin = await app.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      cookie: signedIn.cookie,
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutNoOrigin.statusCode, 403);
  assert.equal(logoutNoOrigin.json().error, "CSRF_ORIGIN_REQUIRED");

  const logoutBadOrigin = await app.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      origin: "http://evil.local",
      cookie: signedIn.cookie,
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutBadOrigin.statusCode, 403);
  assert.equal(logoutBadOrigin.json().error, "ORIGIN_NOT_ALLOWED");

  const logoutMissingCookie = await app.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      origin: "http://localhost:5173",
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutMissingCookie.statusCode, 401);
  assert.equal(logoutMissingCookie.json().error, "UNAUTHENTICATED");

  const logoutInvalidCookie = await app.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      origin: "http://localhost:5173",
      cookie: "continuum_sid=invalid-session",
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutInvalidCookie.statusCode, 401);
  assert.equal(logoutInvalidCookie.json().error, "INVALID_SESSION");

  const logoutAllNoOrigin = await app.inject({
    method: "POST",
    url: "/auth/logout-all",
    headers: {
      cookie: signedIn.cookie,
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutAllNoOrigin.statusCode, 403);
  assert.equal(logoutAllNoOrigin.json().error, "CSRF_ORIGIN_REQUIRED");

  const logoutAllBadOrigin = await app.inject({
    method: "POST",
    url: "/auth/logout-all",
    headers: {
      origin: "http://evil.local",
      cookie: signedIn.cookie,
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutAllBadOrigin.statusCode, 403);
  assert.equal(logoutAllBadOrigin.json().error, "ORIGIN_NOT_ALLOWED");

  const logoutAllValid = await app.inject({
    method: "POST",
    url: "/auth/logout-all",
    headers: {
      origin: "http://localhost:5173",
      cookie: signedIn.cookie,
      "content-type": "application/json"
    },
    payload: {}
  });
  assert.equal(logoutAllValid.statusCode, 200);

  const meAfterLogoutAll = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: {
      origin: "http://localhost:5173",
      cookie: signedIn.cookie
    }
  });
  assert.equal(meAfterLogoutAll.statusCode, 401);
  assert.equal(meAfterLogoutAll.json().error, "SESSION_EXPIRED_OR_REVOKED");
});
