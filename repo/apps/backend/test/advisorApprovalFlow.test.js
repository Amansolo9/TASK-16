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

test("advisor approves registration and finalizes state", async () => {
  const advisorId = await createUser({ username: "advisorA", displayName: "Advisor A", roles: ["staff"] });
  await createUser({ username: "participantA", displayName: "Participant A", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const participantLogin = await login(app, { username: "participantA", password: "password123456" });
  const submit = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { sessionId, advisorId }
  });
  assert.equal(submit.statusCode, 200);

  const advisorLogin = await login(app, { username: "advisorA", password: "password123456" });
  const pending = await app.inject({
    method: "GET",
    url: "/registration/advisor-bindings/pending",
    headers: authHeaders(advisorLogin.cookie)
  });
  assert.equal(pending.statusCode, 200);
  assert.equal(pending.json().items.length, 1);

  const bindId = pending.json().items[0].id;
  const approve = await app.inject({
    method: "POST",
    url: `/registration/advisor-bindings/${bindId}/approve`,
    headers: { ...authHeaders(advisorLogin.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(approve.statusCode, 200);

  const reg = await dbQuery("SELECT status FROM registrations WHERE session_id = $1", [sessionId]);
  assert.equal(reg.rows[0].status, "confirmed");

  const bind = await dbQuery("SELECT status FROM advisor_bind_requests WHERE id = $1", [bindId]);
  assert.equal(bind.rows[0].status, "approved");
  assert.ok(advisorId);
});

test("advisor reject and unauthorized approval blocked", async () => {
  const advisorId = await createUser({ username: "advisorB", displayName: "Advisor B", roles: ["reviewer"] });
  await createUser({ username: "participantB", displayName: "Participant B", roles: ["participant"] });
  await createUser({ username: "outsider", displayName: "Outsider", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const participantLogin = await login(app, { username: "participantB", password: "password123456" });
  await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { sessionId, advisorId }
  });

  const advisorLogin = await login(app, { username: "advisorB", password: "password123456" });
  const pending = await app.inject({ method: "GET", url: "/registration/advisor-bindings/pending", headers: authHeaders(advisorLogin.cookie) });
  const bindId = pending.json().items[0].id;

  const outsiderLogin = await login(app, { username: "outsider", password: "password123456" });
  const unauthorized = await app.inject({
    method: "POST",
    url: `/registration/advisor-bindings/${bindId}/approve`,
    headers: { ...authHeaders(outsiderLogin.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(unauthorized.statusCode, 403);

  const reject = await app.inject({
    method: "POST",
    url: `/registration/advisor-bindings/${bindId}/reject`,
    headers: { ...authHeaders(advisorLogin.cookie), "content-type": "application/json" },
    payload: { reason: "Not eligible" }
  });
  assert.equal(reject.statusCode, 200);

  const reg = await dbQuery("SELECT status FROM registrations WHERE session_id = $1", [sessionId]);
  assert.equal(reg.rows[0].status, "rejected");
});

test("advisor final decision auto-closes sibling pending requests", async () => {
  const advisorA = await createUser({ username: "advisorC", displayName: "Advisor C", roles: ["staff"] });
  const advisorB = await createUser({ username: "advisorD", displayName: "Advisor D", roles: ["staff"] });
  await createUser({ username: "participantC", displayName: "Participant C", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const participantLogin = await login(app, { username: "participantC", password: "password123456" });
  const submit = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { sessionId, advisorId: advisorA }
  });
  assert.equal(submit.statusCode, 200);

  const registrationId = await dbQuery("SELECT id FROM registrations WHERE session_id = $1", [sessionId]);
  await app.inject({
    method: "POST",
    url: "/registration/advisor-bindings/request",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { registrationId: registrationId.rows[0].id, advisorId: advisorB }
  });

  const advisorALogin = await login(app, { username: "advisorC", password: "password123456" });
  const advisorAQueue = await app.inject({
    method: "GET",
    url: "/registration/advisor-bindings/pending",
    headers: authHeaders(advisorALogin.cookie)
  });

  const approve = await app.inject({
    method: "POST",
    url: `/registration/advisor-bindings/${advisorAQueue.json().items[0].id}/approve`,
    headers: { ...authHeaders(advisorALogin.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(approve.statusCode, 200);

  const advisorBLogin = await login(app, { username: "advisorD", password: "password123456" });
  const advisorBQueue = await app.inject({
    method: "GET",
    url: "/registration/advisor-bindings/pending",
    headers: authHeaders(advisorBLogin.cookie)
  });
  assert.equal(advisorBQueue.json().items.length, 0);

  const reg = await dbQuery("SELECT status FROM registrations WHERE id = $1", [registrationId.rows[0].id]);
  assert.equal(reg.rows[0].status, "confirmed");

  const sibling = await dbQuery(
    `SELECT status, review_note
     FROM advisor_bind_requests
     WHERE registration_id = $1 AND advisor_id = $2`,
    [registrationId.rows[0].id, advisorB]
  );
  assert.equal(sibling.rows[0].status, "rejected");
  assert.equal(String(sibling.rows[0].review_note || "").includes("Auto-closed"), true);
});

test("team advisor resolution enforces compare-and-set registration state", async () => {
  const advisorA = await createUser({ username: "advisorE", displayName: "Advisor E", roles: ["reviewer"] });
  const advisorB = await createUser({ username: "advisorF", displayName: "Advisor F", roles: ["reviewer"] });
  const ownerId = await createUser({ username: "team-owner-r", displayName: "Team Owner R", roles: ["participant"] });
  const memberId = await createUser({ username: "team-member-r", displayName: "Team Member R", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId, name: "Lifecycle Team" });
  await addTeamMember(teamId, memberId);
  const { sessionId } = await createClassAndSession();

  const ownerLogin = await login(app, { username: "team-owner-r", password: "password123456" });
  const submit = await app.inject({
    method: "POST",
    url: "/registration/team-register",
    headers: { ...authHeaders(ownerLogin.cookie), "content-type": "application/json" },
    payload: { teamId, sessionId, advisorId: advisorA }
  });
  assert.equal(submit.statusCode, 200);

  await app.inject({
    method: "POST",
    url: "/registration/team-advisor-bindings/request",
    headers: { ...authHeaders(ownerLogin.cookie), "content-type": "application/json" },
    payload: { teamRegistrationId: submit.json().registration.id, advisorId: advisorB }
  });

  const advisorBLogin = await login(app, { username: "advisorF", password: "password123456" });
  const queueB = await app.inject({
    method: "GET",
    url: "/registration/advisor-bindings/pending",
    headers: authHeaders(advisorBLogin.cookie)
  });
  const reject = await app.inject({
    method: "POST",
    url: `/registration/team-advisor-bindings/${queueB.json().items[0].id}/reject`,
    headers: { ...authHeaders(advisorBLogin.cookie), "content-type": "application/json" },
    payload: { reason: "Capacity plan" }
  });
  assert.equal(reject.statusCode, 200);

  const advisorALogin = await login(app, { username: "advisorE", password: "password123456" });
  const queueA = await app.inject({
    method: "GET",
    url: "/registration/advisor-bindings/pending",
    headers: authHeaders(advisorALogin.cookie)
  });
  assert.equal(queueA.json().items.length, 0);

  const reg = await dbQuery("SELECT status FROM team_registrations WHERE id = $1", [submit.json().registration.id]);
  assert.equal(reg.rows[0].status, "rejected");
});

test("binding request creation requires pending_advisor status", async () => {
  const advisor = await createUser({ username: "advisorG", displayName: "Advisor G", roles: ["staff"] });
  await createUser({ username: "participantG", displayName: "Participant G", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const participantLogin = await login(app, { username: "participantG", password: "password123456" });
  const submit = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { sessionId, advisorId: advisor }
  });
  assert.equal(submit.statusCode, 200);

  const regId = await dbQuery("SELECT id FROM registrations WHERE session_id = $1", [sessionId]);
  await dbQuery("UPDATE registrations SET status = 'confirmed' WHERE id = $1", [regId.rows[0].id]);

  const requestAgain = await app.inject({
    method: "POST",
    url: "/registration/advisor-bindings/request",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { registrationId: regId.rows[0].id, advisorId: advisor }
  });
  assert.equal(requestAgain.statusCode, 409);
  assert.equal(requestAgain.json().error, "REGISTRATION_NOT_PENDING_ADVISOR");
});

test("repeated individual advisor request submission is idempotent", async () => {
  const advisor = await createUser({ username: "advisorH", displayName: "Advisor H", roles: ["staff"] });
  await createUser({ username: "participantH", displayName: "Participant H", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const participantLogin = await login(app, { username: "participantH", password: "password123456" });
  const submit = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { sessionId }
  });
  assert.equal(submit.statusCode, 200);

  const registrationId = submit.json().registration.id;
  const first = await app.inject({
    method: "POST",
    url: "/registration/advisor-bindings/request",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { registrationId, advisorId: advisor }
  });
  assert.equal(first.statusCode, 200);

  const second = await app.inject({
    method: "POST",
    url: "/registration/advisor-bindings/request",
    headers: { ...authHeaders(participantLogin.cookie), "content-type": "application/json" },
    payload: { registrationId, advisorId: advisor }
  });
  assert.equal(second.statusCode, 200);

  const rows = await dbQuery(
    `SELECT count(*)::int AS n
     FROM advisor_bind_requests
     WHERE registration_id = $1
       AND advisor_id = $2
       AND status = 'pending'`,
    [registrationId, advisor]
  );
  assert.equal(rows.rows[0].n, 1);
});
