import test from "node:test";
import assert from "node:assert/strict";
import {
  addTeamMember,
  authHeaders,
  buildTestApp,
  createClassAndSession,
  createTeamWithOwner,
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

test("individual registration submission and duplicate prevention", async () => {
  await createUser({ username: "advisor", displayName: "Advisor", roles: ["staff"] });
  const participantId = await createUser({ username: "p1", displayName: "Participant One", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const { cookie } = await login(app, { username: "p1", password: "password123456" });

  const first = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { sessionId }
  });
  assert.equal(first.statusCode, 200);

  const second = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { sessionId }
  });
  assert.equal(second.statusCode, 409);
  assert.ok(second.json().reasonCodes.includes("DUPLICATE_REGISTRATION"));

  const db = await dbQuery("SELECT status FROM registrations WHERE user_id = $1 AND session_id = $2", [participantId, sessionId]);
  assert.equal(db.rowCount, 1);
  assert.equal(db.rows[0].status, "pending_advisor");
});

test("registration window and seat quota enforcement", async () => {
  const userA = await createUser({ username: "quotaA", displayName: "Quota A", roles: ["participant"] });
  await createUser({ username: "quotaB", displayName: "Quota B", roles: ["participant"] });

  const { sessionId: closedSessionId } = await createClassAndSession({
    openAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
    closeAt: new Date(Date.now() - 2 * 60 * 60 * 1000)
  });

  const { sessionId: quotaSessionId } = await createClassAndSession({ seatQuota: 1 });
  await dbQuery("INSERT INTO registrations(user_id, session_id, status) VALUES ($1, $2, 'confirmed')", [userA, quotaSessionId]);

  const { cookie } = await login(app, { username: "quotaB", password: "password123456" });

  const closed = await app.inject({
    method: "POST",
    url: "/registration/eligibility-check",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { sessionId: closedSessionId, targetType: "individual" }
  });
  assert.equal(closed.statusCode, 200);
  assert.ok(closed.json().reasonCodes.includes("WINDOW_CLOSED"));

  const quota = await app.inject({
    method: "POST",
    url: "/registration/eligibility-check",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { sessionId: quotaSessionId, targetType: "individual" }
  });
  assert.ok(quota.json().reasonCodes.includes("SEAT_QUOTA_REACHED"));
});

test("team registration and overlap conflict detection", async () => {
  const ownerId = await createUser({ username: "owner", displayName: "Team Owner", roles: ["participant"] });
  const memberId = await createUser({ username: "member", displayName: "Team Member", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId, name: "Alpha Team" });
  await addTeamMember(teamId, memberId);

  const now = Date.now();
  const base = await createClassAndSession({
    startsAt: new Date(now + 2 * 60 * 60 * 1000),
    endsAt: new Date(now + 3 * 60 * 60 * 1000)
  });
  const overlapping = await createClassAndSession({
    startsAt: new Date(now + 2.5 * 60 * 60 * 1000),
    endsAt: new Date(now + 3.5 * 60 * 60 * 1000)
  });

  const { cookie } = await login(app, { username: "owner", password: "password123456" });

  const teamRegister = await app.inject({
    method: "POST",
    url: "/registration/team-register",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { teamId, sessionId: base.sessionId }
  });
  assert.equal(teamRegister.statusCode, 200);

  const overlapCheck = await app.inject({
    method: "POST",
    url: "/registration/eligibility-check",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { targetType: "team", teamId, sessionId: overlapping.sessionId }
  });
  assert.equal(overlapCheck.statusCode, 200);
  assert.ok(overlapCheck.json().reasonCodes.includes("TEAM_OVERLAPPING_SESSION"));
});

test("concurrent duplicate individual submissions return domain-safe responses", async () => {
  await createUser({ username: "race-user", displayName: "Race User", roles: ["participant"] });
  const { sessionId } = await createClassAndSession({ seatQuota: 50 });
  const { cookie } = await login(app, { username: "race-user", password: "password123456" });

  const headers = { ...authHeaders(cookie), "content-type": "application/json" };
  const [first, second] = await Promise.all([
    app.inject({ method: "POST", url: "/registration/register", headers, payload: { sessionId } }),
    app.inject({ method: "POST", url: "/registration/register", headers, payload: { sessionId } })
  ]);

  const statuses = [first.statusCode, second.statusCode].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);
  const conflict = first.statusCode === 409 ? first.json() : second.json();
  assert.ok((conflict.reasonCodes || []).includes("DUPLICATE_REGISTRATION"));
});
