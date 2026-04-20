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

test("signup enforces password length and stores hashed credentials", async () => {
  const shortSignup = await app.inject({
    method: "POST",
    url: "/auth/signup",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: {
      username: "short-user",
      displayName: "Short User",
      mobile: "5551000001",
      password: "short",
      confirmPassword: "short"
    }
  });
  assert.equal(shortSignup.statusCode, 400);

  const signup = await app.inject({
    method: "POST",
    url: "/auth/signup",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: {
      username: "secure-user",
      displayName: "Secure User",
      mobile: "5551000002",
      password: "supersecure123",
      confirmPassword: "supersecure123"
    }
  });
  assert.equal(signup.statusCode, 202);
  assert.equal(signup.json().status, "pending_approval");

  const db = await dbQuery(
    `SELECT password_hash, password_algo, password_params_version, account_status
     FROM users
     WHERE username = 'secure-user'`
  );
  assert.equal(db.rowCount, 1);
  assert.equal(db.rows[0].password_algo, "argon2id");
  assert.equal(db.rows[0].password_hash.includes("supersecure123"), false);
  assert.equal(db.rows[0].account_status, "pending");
  assert.equal(Number(db.rows[0].password_params_version) >= 1, true);
});

test("signup rejects confirm mismatch and duplicate usernames", async () => {
  const mismatch = await app.inject({
    method: "POST",
    url: "/auth/signup",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: {
      username: "mismatch-user",
      displayName: "Mismatch User",
      mobile: "5551000011",
      password: "password123456",
      confirmPassword: "password123457"
    }
  });
  assert.equal(mismatch.statusCode, 400);
  assert.equal(mismatch.json().error, "PASSWORD_CONFIRM_MISMATCH");

  const first = await app.inject({
    method: "POST",
    url: "/auth/signup",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: {
      username: "dupe-user",
      displayName: "Dupe User",
      mobile: "5551000012",
      password: "password123456",
      confirmPassword: "password123456"
    }
  });
  assert.equal(first.statusCode, 202);

  const duplicate = await app.inject({
    method: "POST",
    url: "/auth/signup",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: {
      username: "dupe-user",
      displayName: "Dupe User 2",
      mobile: "5551000013",
      password: "password123456",
      confirmPassword: "password123456"
    }
  });
  assert.equal(duplicate.statusCode, 409);
  assert.equal(duplicate.json().error, "USERNAME_ALREADY_EXISTS");
});

test("login rejects malformed payloads", async () => {
  await createUser({ username: "malformed-login", displayName: "Malformed Login", roles: ["participant"] });

  const missingPassword = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "malformed-login" }
  });
  assert.equal(missingPassword.statusCode, 400);

  const missingUsername = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { password: "password123456" }
  });
  assert.equal(missingUsername.statusCode, 400);

  const shortPassword = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "malformed-login", password: "short" }
  });
  assert.equal(shortPassword.statusCode, 400);
});

test("login lockout triggers after failed attempts and unlocks after lock expiry", async () => {
  const userId = await createUser({ username: "lock-user", displayName: "Lock User", roles: ["participant"] });

  for (let i = 0; i < 4; i += 1) {
    const fail = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      payload: { username: "lock-user", password: "wrongpassword999" }
    });
    assert.equal(fail.statusCode, 401);
  }

  const locked = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { origin: "http://localhost:5173", "content-type": "application/json" },
    payload: { username: "lock-user", password: "wrongpassword999" }
  });
  assert.equal(locked.statusCode, 423);
  assert.equal(locked.json().error, "ACCOUNT_LOCKED_15_MIN");

  const lockState = await dbQuery(
    `SELECT is_locked, failed_attempts, lock_until
     FROM users
     WHERE id = $1`,
    [userId]
  );
  assert.equal(lockState.rows[0].is_locked, true);
  assert.equal(lockState.rows[0].failed_attempts, 0);
  assert.ok(lockState.rows[0].lock_until);

  await dbQuery(
    `UPDATE users
     SET lock_until = now() - interval '1 minute',
         is_locked = true
     WHERE id = $1`,
    [userId]
  );

  const success = await login(app, { username: "lock-user", password: "password123456" });
  assert.equal(success.res.statusCode, 200);

  const after = await dbQuery(
    `SELECT is_locked, lock_until, failed_attempts
     FROM users
     WHERE id = $1`,
    [userId]
  );
  assert.equal(after.rows[0].is_locked, false);
  assert.equal(after.rows[0].lock_until, null);
  assert.equal(after.rows[0].failed_attempts, 0);

  const me = await app.inject({ method: "GET", url: "/auth/me", headers: authHeaders(success.cookie) });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().username, "lock-user");
});
