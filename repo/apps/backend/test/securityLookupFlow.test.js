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

async function setupConfirmedSessionForUser({ username = "sec-user", displayName = "Security User", badgeCode = "BADGE-SEC-1" } = {}) {
  const participantId = await createUser({
    username,
    displayName,
    roles: ["participant"],
    mobile: "5552211000",
    badgeCode
  });
  const session = await createClassAndSession({
    buildingCode: "BLD-A",
    startsAt: new Date(Date.now() - 5 * 60 * 1000),
    endsAt: new Date(Date.now() + 55 * 60 * 1000)
  });
  await dbQuery("INSERT INTO registrations(user_id, session_id, status) VALUES ($1, $2, 'confirmed')", [participantId, session.sessionId]);
  return { participantId, sessionId: session.sessionId };
}

test("identifier lookup supports badge and mobile and masks mobile value", async () => {
  await createUser({ username: "sec-officer", displayName: "Security Officer", roles: ["security_officer"] });
  const targetId = await createUser({
    username: "lookup-target",
    displayName: "Lookup Target",
    roles: ["participant"],
    mobile: "5557778888",
    badgeCode: "BADGE-LOOKUP-1"
  });

  const officer = await login(app, { username: "sec-officer", password: "password123456" });

  const byBadge = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { badgeCode: "BADGE-LOOKUP-1" }
  });
  assert.equal(byBadge.statusCode, 200);
  assert.equal(byBadge.json().user.id, targetId);
  assert.equal(byBadge.json().user.mobile_masked, "555****888");

  const byMobile = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { mobile: "5557778888" }
  });
  assert.equal(byMobile.statusCode, 200);
  assert.equal(byMobile.json().user.id, targetId);
  assert.equal(byMobile.json().user.mobile_masked, "555****888");

  const notFound = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { badgeCode: "BADGE-NOT-FOUND" }
  });
  assert.equal(notFound.statusCode, 404);
  assert.equal(notFound.json().error, "IDENTIFIER_NOT_FOUND");

  const invalidNull = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { badgeCode: null }
  });
  assert.equal(invalidNull.statusCode, 400);

  const invalidBoth = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { badgeCode: "BADGE-LOOKUP-1", mobile: "5557778888" }
  });
  assert.equal(invalidBoth.statusCode, 400);
});

test("mobile lookup returns deterministic ambiguity error when multiple users match", async () => {
  await createUser({ username: "sec-officer-amb", displayName: "Security Officer Amb", roles: ["security_officer"] });
  await createUser({ username: "amb-user-a", displayName: "Ambiguous A", roles: ["participant"], mobile: "5551112222", badgeCode: "AMB-A" });
  await createUser({ username: "amb-user-b", displayName: "Ambiguous B", roles: ["participant"], mobile: "5551112222", badgeCode: "AMB-B" });

  const officer = await login(app, { username: "sec-officer-amb", password: "password123456" });

  const ambiguous = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { mobile: "5551112222" }
  });
  assert.equal(ambiguous.statusCode, 409);
  assert.equal(ambiguous.json().error, "IDENTIFIER_AMBIGUOUS");
  assert.equal(ambiguous.json().resolution, "USE_BADGE_CODE_OR_SELECT_CANDIDATE");
  assert.equal(Array.isArray(ambiguous.json().candidates), true);
  assert.equal(ambiguous.json().candidates.length >= 2, true);

  const resolved = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier/resolve",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { mobile: "5551112222", userId: ambiguous.json().candidates[0].id }
  });
  assert.equal(resolved.statusCode, 200);
  assert.equal(resolved.json().user.id, ambiguous.json().candidates[0].id);

  const invalidResolve = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier/resolve",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { mobile: "5551112222", userId: "11111111-1111-1111-1111-111111111111" }
  });
  assert.equal(invalidResolve.statusCode, 404);
  assert.equal(invalidResolve.json().error, "IDENTIFIER_RESOLUTION_NOT_FOUND");

  const byBadge = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { badgeCode: "AMB-B" }
  });
  assert.equal(byBadge.statusCode, 200);
  assert.equal(byBadge.json().user.username, "amb-user-b");
});

test("exceptions query supports filtering, sorting, and pagination boundaries", async () => {
  await createUser({ username: "sec-officer-ex", displayName: "Security Officer Ex", roles: ["security_officer"] });
  const userId = await createUser({ username: "ex-user", displayName: "Exception User", roles: ["participant"] });

  const classA = await createClassAndSession({
    buildingCode: "BLD-A",
    startsAt: new Date(Date.now() - 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 60 * 60 * 1000)
  });
  const classB = await createClassAndSession({
    buildingCode: "BLD-B",
    startsAt: new Date(Date.now() - 60 * 60 * 1000),
    endsAt: new Date(Date.now() + 60 * 60 * 1000)
  });

  const ledgerA = await dbQuery(
    `INSERT INTO checkin_ledger(user_id, session_id, building_code, checkin_at)
     VALUES ($1, $2, 'BLD-A', now() - interval '20 minutes')
     RETURNING id`,
    [userId, classA.sessionId]
  );
  const ledgerB = await dbQuery(
    `INSERT INTO checkin_ledger(user_id, session_id, building_code, checkin_at)
     VALUES ($1, $2, 'BLD-B', now() - interval '10 minutes')
     RETURNING id`,
    [userId, classB.sessionId]
  );

  await dbQuery(
    `INSERT INTO entry_exceptions(user_id, session_id, ledger_id, exception_type, details, created_at)
     VALUES
       ($1, $2, $3, 'overtime_stay', '{"mins":45}', now() - interval '9 minutes'),
       ($1, $4, $5, 'cross_location_attempt', '{"from":"BLD-A","to":"BLD-B"}', now() - interval '4 minutes')`,
    [userId, classA.sessionId, ledgerA.rows[0].id, classB.sessionId, ledgerB.rows[0].id]
  );

  const officer = await login(app, { username: "sec-officer-ex", password: "password123456" });

  const filteredType = await app.inject({
    method: "GET",
    url: "/security/exceptions?exceptionType=overtime_stay",
    headers: authHeaders(officer.cookie)
  });
  assert.equal(filteredType.statusCode, 200);
  assert.equal(filteredType.json().items.length, 1);
  assert.equal(filteredType.json().items[0].exception_type, "overtime_stay");

  const filteredBuilding = await app.inject({
    method: "GET",
    url: "/security/exceptions?buildingCode=BLD-B",
    headers: authHeaders(officer.cookie)
  });
  assert.equal(filteredBuilding.statusCode, 200);
  assert.equal(filteredBuilding.json().items.length, 1);
  assert.equal(filteredBuilding.json().items[0].exception_type, "cross_location_attempt");

  const ordered = await app.inject({
    method: "GET",
    url: "/security/exceptions?limit=2&offset=0",
    headers: authHeaders(officer.cookie)
  });
  assert.equal(ordered.statusCode, 200);
  assert.equal(ordered.json().items[0].exception_type, "cross_location_attempt");

  const paged = await app.inject({
    method: "GET",
    url: "/security/exceptions?limit=1&offset=1",
    headers: authHeaders(officer.cookie)
  });
  assert.equal(paged.statusCode, 200);
  assert.equal(paged.json().items.length, 1);
  assert.equal(paged.json().items[0].exception_type, "overtime_stay");
});

test("anti-passback override records audit details and reason", async () => {
  await createUser({ username: "sec-officer-ovr", displayName: "Security Officer Ovr", roles: ["security_officer"] });
  const { participantId, sessionId } = await setupConfirmedSessionForUser({
    username: "override-user",
    displayName: "Override User",
    badgeCode: "BADGE-OVR-1"
  });

  const officer = await login(app, { username: "sec-officer-ovr", password: "password123456" });

  const firstCheckin = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A" }
  });
  assert.equal(firstCheckin.statusCode, 200);

  const blocked = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A" }
  });
  assert.equal(blocked.statusCode, 409);
  assert.equal(blocked.json().error, "ANTI_PASSBACK_BLOCKED");

  const override = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { userId: participantId, sessionId, buildingCode: "BLD-A", overrideReason: "Turnstile retry" }
  });
  assert.equal(override.statusCode, 200);

  const overrides = await app.inject({
    method: "GET",
    url: `/security/overrides?userId=${participantId}`,
    headers: authHeaders(officer.cookie)
  });
  assert.equal(overrides.statusCode, 200);
  assert.equal(overrides.json().items.length > 0, true);
  assert.equal(overrides.json().items[0].override_reason, "Turnstile retry");
  assert.equal(overrides.json().items[0].override_type, "anti_passback_bypass");
});

test("eligible sessions include confirmed team registrations for team members", async () => {
  await createUser({ username: "sec-officer-team", displayName: "Security Team Officer", roles: ["security_officer"] });
  const ownerId = await createUser({ username: "team-owner", displayName: "Team Owner", roles: ["participant"] });
  const memberId = await createUser({ username: "team-member", displayName: "Team Member", roles: ["participant"] });

  const teamId = await createTeamWithOwner({ ownerId, name: "Team Lookup" });
  await addTeamMember(teamId, memberId);

  const teamSession = await createClassAndSession({ title: "Team Session", startsAt: new Date(Date.now() + 10 * 60 * 1000) });
  const individualSession = await createClassAndSession({ title: "Individual Session", startsAt: new Date(Date.now() + 20 * 60 * 1000) });

  await dbQuery("INSERT INTO team_registrations(team_id, session_id, requested_by, status) VALUES ($1, $2, $3, 'confirmed')", [teamId, teamSession.sessionId, ownerId]);
  await dbQuery("INSERT INTO registrations(user_id, session_id, status) VALUES ($1, $2, 'confirmed')", [memberId, individualSession.sessionId]);

  const officer = await login(app, { username: "sec-officer-team", password: "password123456" });
  const response = await app.inject({
    method: "GET",
    url: `/security/eligible-sessions/${memberId}`,
    headers: authHeaders(officer.cookie)
  });

  assert.equal(response.statusCode, 200);
  const items = response.json().items;
  assert.equal(items.length, 2);
  assert.ok(items.some((item) => item.session_id === teamSession.sessionId && item.registration_type === "team"));
  assert.ok(items.some((item) => item.session_id === individualSession.sessionId && item.registration_type === "individual"));
});

test("security officer-only endpoints reject non-security roles", async () => {
  await createUser({ username: "regular-user", displayName: "Regular User", roles: ["participant"] });
  const regular = await login(app, { username: "regular-user", password: "password123456" });

  const lookupForbidden = await app.inject({
    method: "POST",
    url: "/security/lookup-identifier",
    headers: { ...authHeaders(regular.cookie), "content-type": "application/json" },
    payload: { badgeCode: "BADGE-X" }
  });
  assert.equal(lookupForbidden.statusCode, 403);

  const activeLedgerForbidden = await app.inject({
    method: "GET",
    url: "/security/active-ledger",
    headers: authHeaders(regular.cookie)
  });
  assert.equal(activeLedgerForbidden.statusCode, 403);

  const checkinForbidden = await app.inject({
    method: "POST",
    url: "/security/check-in",
    headers: { ...authHeaders(regular.cookie), "content-type": "application/json" },
    payload: {
      userId: "11111111-1111-1111-1111-111111111111",
      sessionId: "22222222-2222-2222-2222-222222222222",
      buildingCode: "BLD-A"
    }
  });
  assert.equal(checkinForbidden.statusCode, 403);
});
