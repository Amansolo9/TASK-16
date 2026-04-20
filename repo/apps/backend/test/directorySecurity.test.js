import test from "node:test";
import assert from "node:assert/strict";
import {
  authHeaders,
  buildTestApp,
  createTeamWithOwner,
  createUser,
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

test("directory lookup enforces team membership and excludes existing members", async () => {
  const ownerId = await createUser({ username: "dir-owner", displayName: "Owner", roles: ["participant"] });
  const memberId = await createUser({ username: "dir-member", displayName: "Member", roles: ["participant"] });
  const outsiderId = await createUser({ username: "dir-outsider", displayName: "Outsider", roles: ["participant"] });
  await createUser({ username: "dir-candidate", displayName: "Candidate User", roles: ["participant"] });

  const teamId = await createTeamWithOwner({ ownerId, name: "Directory Team" });
  const ownerLogin = await login(app, { username: "dir-owner", password: "password123456" });

  await app.inject({
    method: "POST",
    url: `/registration/teams/${teamId}/invite`,
    headers: { ...authHeaders(ownerLogin.cookie), "content-type": "application/json" },
    payload: { invitedUserId: memberId }
  });

  const memberLogin = await login(app, { username: "dir-member", password: "password123456" });
  const myInvites = await app.inject({ method: "GET", url: "/registration/team-invites/my", headers: authHeaders(memberLogin.cookie) });
  const accept = await app.inject({
    method: "POST",
    url: `/registration/teams/invites/${myInvites.json().items[0].id}/accept`,
    headers: { ...authHeaders(memberLogin.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(accept.statusCode, 200);

  const ownerLookup = await app.inject({
    method: "GET",
    url: `/registration/directory?teamId=${teamId}&query=dir`,
    headers: authHeaders(ownerLogin.cookie)
  });
  assert.equal(ownerLookup.statusCode, 200);
  const ids = ownerLookup.json().items.map((item) => item.id);
  assert.equal(ids.includes(ownerId), false);
  assert.equal(ids.includes(memberId), false);

  const outsiderLogin = await login(app, { username: "dir-outsider", password: "password123456" });
  const forbidden = await app.inject({
    method: "GET",
    url: `/registration/directory?teamId=${teamId}&query=dir`,
    headers: authHeaders(outsiderLogin.cookie)
  });
  assert.equal(forbidden.statusCode, 403);
  assert.ok(outsiderId);
});

test("directory lookup validates input and rate limits heavy queries", async () => {
  const ownerId = await createUser({ username: "dir-owner-2", displayName: "Owner Two", roles: ["participant"] });
  await createUser({ username: "dir-target-2", displayName: "Directory Target", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId, name: "Directory Team 2" });

  const ownerLogin = await login(app, { username: "dir-owner-2", password: "password123456" });

  const missingTeam = await app.inject({
    method: "GET",
    url: "/registration/directory?query=ab",
    headers: authHeaders(ownerLogin.cookie)
  });
  assert.equal(missingTeam.statusCode, 400);
  assert.equal(missingTeam.json().error, "TEAM_ID_REQUIRED");

  const shortQuery = await app.inject({
    method: "GET",
    url: `/registration/directory?teamId=${teamId}&query=a`,
    headers: authHeaders(ownerLogin.cookie)
  });
  assert.equal(shortQuery.statusCode, 400);
  assert.equal(shortQuery.json().error, "QUERY_TOO_SHORT");

  for (let i = 0; i < 20; i += 1) {
    const res = await app.inject({
      method: "GET",
      url: `/registration/directory?teamId=${teamId}&query=di`,
      headers: authHeaders(ownerLogin.cookie)
    });
    assert.equal(res.statusCode, 200);
  }

  const blocked = await app.inject({
    method: "GET",
    url: `/registration/directory?teamId=${teamId}&query=di`,
    headers: authHeaders(ownerLogin.cookie)
  });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error, "RATE_LIMITED");
});

test("directory lookup blocks broad unique-query enumeration patterns", async () => {
  const ownerId = await createUser({ username: "dir-owner-3", displayName: "Owner Three", roles: ["participant"] });
  await createUser({ username: "dir-target-3", displayName: "Directory Target Three", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId, name: "Directory Team 3" });
  const ownerLogin = await login(app, { username: "dir-owner-3", password: "password123456" });

  for (let i = 0; i < 8; i += 1) {
    const res = await app.inject({
      method: "GET",
      url: `/registration/directory?teamId=${teamId}&query=abc${i}`,
      headers: authHeaders(ownerLogin.cookie)
    });
    assert.equal(res.statusCode, 200);
  }

  const blocked = await app.inject({
    method: "GET",
    url: `/registration/directory?teamId=${teamId}&query=abc9`,
    headers: authHeaders(ownerLogin.cookie)
  });
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.json().error, "DIRECTORY_ENUMERATION_GUARD");
});
