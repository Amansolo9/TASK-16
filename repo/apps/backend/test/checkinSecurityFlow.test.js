import test from "node:test";
import assert from "node:assert/strict";
import {
  authHeaders,
  buildTestApp,
  createClassAndSession,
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

async function setupConfirmedRegistration({ buildingCode = "BLD-A", startsAt, endsAt } = {}) {
  const securityId = await createUser({ username: "sec", displayName: "Security", roles: ["security_officer"] });
  const participantId = await createUser({
    username: "entry-user",
    displayName: "Entry User",
    roles: ["participant"],
    badgeCode: "BADGE-ENTRY-001"
  });
  const { sessionId } = await createClassAndSession({
    buildingCode,
    startsAt: startsAt || new Date(Date.now() - 10 * 60 * 1000),
    endsAt: endsAt || new Date(Date.now() + 50 * 60 * 1000)
  });
  await dbQuery("INSERT INTO registrations(user_id, session_id, status) VALUES ($1, $2, 'confirmed')", [participantId, sessionId]);
  return { securityId, participantId, sessionId };
}

test("anti-passback blocks second check-in unless override provided", async () => {
  const { participantId, sessionId } = await setupConfirmedRegistration();
  const securityLogin = await login(app, { username: "sec", password: "password123456" });

  const first = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A" }
  });
  assert.equal(first.statusCode, 200);

  const blocked = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A" }
  });
  assert.equal(blocked.statusCode, 409);
  assert.equal(blocked.json().error, "ANTI_PASSBACK_BLOCKED");

  const override = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A", overrideReason: "Gate retry" }
  });
  assert.equal(override.statusCode, 200);

  const shortOverride = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A", overrideReason: "short" }
  });
  assert.equal(shortOverride.statusCode, 400);
  assert.equal(shortOverride.json().error, "OVERRIDE_REASON_TOO_SHORT");
});

test("concurrent check-in attempts serialize anti-passback for same user", async () => {
  const { participantId, sessionId } = await setupConfirmedRegistration();
  const securityLogin = await login(app, { username: "sec", password: "password123456" });

  const headers = { ...authHeaders(securityLogin.cookie), "content-type": "application/json" };
  const [a, b] = await Promise.all([
    app.inject({ method: "POST", url: "/security/check-in", headers, payload: { userId: participantId, sessionId, buildingCode: "BLD-A" } }),
    app.inject({ method: "POST", url: "/security/check-in", headers, payload: { userId: participantId, sessionId, buildingCode: "BLD-A" } })
  ]);

  const statuses = [a.statusCode, b.statusCode].sort((x, y) => x - y);
  assert.deepEqual(statuses, [200, 409]);
  const blocked = a.statusCode === 409 ? a.json() : b.json();
  assert.equal(blocked.error, "ANTI_PASSBACK_BLOCKED");
});

test("check-in rejects whitespace-only building and override reason", async () => {
  const { participantId, sessionId } = await setupConfirmedRegistration();
  const securityLogin = await login(app, { username: "sec", password: "password123456" });

  const invalidBuilding = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "   " }
  });
  assert.equal(invalidBuilding.statusCode, 400);

  await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A" }
  });

  const whitespaceOverride = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A", overrideReason: "      " }
  });
  assert.equal(whitespaceOverride.statusCode, 409);
  assert.equal(whitespaceOverride.json().error, "ANTI_PASSBACK_BLOCKED");
});

test("blocks blacklisted and expired registration check-in", async () => {
  const expired = await setupConfirmedRegistration({
    startsAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() - 2 * 60 * 60 * 1000)
  });
  await dbQuery("UPDATE users SET is_blacklisted = true WHERE id = $1", [expired.participantId]);

  const securityLogin = await login(app, { username: "sec", password: "password123456" });

  const blacklisted = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: expired.participantId, sessionId: expired.sessionId, buildingCode: "BLD-A" }
  });
  assert.equal(blacklisted.statusCode, 403);
  assert.equal(blacklisted.json().error, "USER_BLACKLISTED");

  await dbQuery("UPDATE users SET is_blacklisted = false WHERE id = $1", [expired.participantId]);

  const expiredAttempt = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: expired.participantId, sessionId: expired.sessionId, buildingCode: "BLD-A" }
  });
  assert.equal(expiredAttempt.statusCode, 409);
  assert.equal(expiredAttempt.json().error, "SESSION_TIME_EXPIRED");
});

test("logs cross-building and overtime exceptions", async () => {
  const { participantId, sessionId } = await setupConfirmedRegistration({ buildingCode: "BLD-A" });
  const securityLogin = await login(app, { username: "sec", password: "password123456" });

  const wrongBuilding = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-Z", overrideReason: "Different gate" }
  });
  assert.equal(wrongBuilding.statusCode, 200);

  const cross = await dbQuery(
    "SELECT count(*)::int AS n FROM entry_exceptions WHERE exception_type = 'cross_location_attempt'"
  );
  assert.equal(cross.rows[0].n, 1);

  const overtimeSession = await createClassAndSession({
    startsAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
    endsAt: new Date(Date.now() - 2 * 60 * 60 * 1000)
  });
  const ledger = await dbQuery(
    `INSERT INTO checkin_ledger(user_id, session_id, building_code, checkin_at)
     VALUES ($1, $2, 'BLD-A', now() - interval '3 hours')
     RETURNING id`,
    [participantId, overtimeSession.sessionId]
  );

  const checkout = await app.inject({
    method: "POST",
    url: "/security/check-out",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { ledgerId: ledger.rows[0].id }
  });
  assert.equal(checkout.statusCode, 200);

  const repeatCheckout = await app.inject({
    method: "POST",
    url: "/security/check-out",
    headers: { ...authHeaders(securityLogin.cookie), "content-type": "application/json" },
    payload: { ledgerId: ledger.rows[0].id }
  });
  assert.equal(repeatCheckout.statusCode, 409);
  assert.equal(repeatCheckout.json().error, "LEDGER_ALREADY_CHECKED_OUT");

  const overtime = await dbQuery(
    "SELECT count(*)::int AS n FROM entry_exceptions WHERE exception_type = 'overtime_stay'"
  );
  assert.equal(overtime.rows[0].n, 1);
});
