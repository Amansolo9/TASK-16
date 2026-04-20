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

test("GET /health returns liveness payload without auth", async () => {
  const res = await app.inject({ method: "GET", url: "/health" });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().ok, true);
});

test("GET /config/public returns configuration snapshot without auth", async () => {
  const res = await app.inject({ method: "GET", url: "/config/public" });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(typeof body.assetPublicPrefix, "string");
  assert.equal(typeof body.assetCacheSeconds, "number");
  assert.equal(typeof body.hasAssetRoot, "boolean");
});

test("GET /registration/catalog returns seeded sessions for authenticated participant", async () => {
  await createUser({ username: "cat-user", displayName: "Cat User", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();
  const { cookie } = await login(app, { username: "cat-user", password: "password123456" });

  const res = await app.inject({
    method: "GET",
    url: "/registration/catalog",
    headers: authHeaders(cookie)
  });
  assert.equal(res.statusCode, 200);
  const items = res.json().items;
  assert.ok(Array.isArray(items));
  assert.ok(items.some((item) => item.id === sessionId));

  const unauth = await app.inject({ method: "GET", url: "/registration/catalog" });
  assert.equal(unauth.statusCode, 401);
});

test("GET /registration/my returns individual and team registrations unified", async () => {
  const advisorId = await createUser({ username: "my-advisor", displayName: "Advisor", roles: ["staff", "reviewer"] });
  const participantId = await createUser({ username: "my-participant", displayName: "Participant", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();

  const { cookie } = await login(app, { username: "my-participant", password: "password123456" });

  const register = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { sessionId, advisorId }
  });
  assert.equal(register.statusCode, 200);

  const res = await app.inject({
    method: "GET",
    url: "/registration/my",
    headers: authHeaders(cookie)
  });
  assert.equal(res.statusCode, 200);
  const items = res.json().items;
  assert.ok(items.length >= 1);
  assert.equal(items[0].registration_type, "individual");
});

test("GET /registration/teams/my returns teams the user belongs to", async () => {
  const userId = await createUser({ username: "teamy", displayName: "Team User", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId: userId, name: "Alpha" });
  const { cookie } = await login(app, { username: "teamy", password: "password123456" });

  const res = await app.inject({
    method: "GET",
    url: "/registration/teams/my",
    headers: authHeaders(cookie)
  });
  assert.equal(res.statusCode, 200);
  const items = res.json().items;
  assert.equal(items.length, 1);
  assert.equal(items[0].id, teamId);
  assert.equal(items[0].role, "owner");
});

test("POST /registration/teams creates team and owner membership", async () => {
  await createUser({ username: "team-owner", displayName: "Team Owner", roles: ["participant"] });
  const { cookie } = await login(app, { username: "team-owner", password: "password123456" });

  const res = await app.inject({
    method: "POST",
    url: "/registration/teams",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: { name: "Bravo Team" }
  });
  assert.equal(res.statusCode, 200);
  const { team } = res.json();
  assert.equal(team.name, "Bravo Team");

  const member = await dbQuery(
    "SELECT role FROM team_members WHERE team_id = $1",
    [team.id]
  );
  assert.equal(member.rows[0].role, "owner");

  const missingName = await app.inject({
    method: "POST",
    url: "/registration/teams",
    headers: { ...authHeaders(cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(missingName.statusCode, 400);
});

test("GET /facilities/rooms returns visible rooms with optional filter", async () => {
  await createUser({ username: "rooms-user", displayName: "Rooms User", roles: ["participant"] });
  await dbQuery(
    `INSERT INTO rooms(building_code, floor_code, room_code, capacity)
     VALUES ('BLD-R', 'F1', 'R101', 20), ('BLD-R', 'F1', 'R102', 30)`
  );
  const { cookie } = await login(app, { username: "rooms-user", password: "password123456" });

  const all = await app.inject({
    method: "GET",
    url: "/facilities/rooms",
    headers: authHeaders(cookie)
  });
  assert.equal(all.statusCode, 200);
  assert.equal(all.json().items.length, 2);

  const filtered = await app.inject({
    method: "GET",
    url: "/facilities/rooms?query=R101",
    headers: authHeaders(cookie)
  });
  assert.equal(filtered.statusCode, 200);
  assert.equal(filtered.json().items.length, 1);
  assert.equal(filtered.json().items[0].room_code, "R101");
});

test("PUT /facilities/sessions/:id updates window and validates chronology", async () => {
  await createUser({ username: "facu-admin", displayName: "Facilities Admin", roles: ["facilities_admin"] });
  await createUser({ username: "facu-user", displayName: "Facilities User", roles: ["participant"] });
  const { sessionId } = await createClassAndSession();
  const admin = await login(app, { username: "facu-admin", password: "password123456" });
  const user = await login(app, { username: "facu-user", password: "password123456" });

  const forbidden = await app.inject({
    method: "PUT",
    url: `/facilities/sessions/${sessionId}`,
    headers: { ...authHeaders(user.cookie), "content-type": "application/json" },
    payload: { seatQuota: 10 }
  });
  assert.equal(forbidden.statusCode, 403);

  const updated = await app.inject({
    method: "PUT",
    url: `/facilities/sessions/${sessionId}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { seatQuota: 25 }
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().session.seat_quota, 25);

  const invalidWindow = await app.inject({
    method: "PUT",
    url: `/facilities/sessions/${sessionId}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      startsAt: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString(),
      endsAt: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString()
    }
  });
  assert.equal(invalidWindow.statusCode, 400);
  assert.equal(invalidWindow.json().error, "INVALID_SESSION_WINDOW");
});

test("GET /community/feed returns visible posts for authenticated users", async () => {
  const authorId = await createUser({ username: "feed-author", displayName: "Feed Author", roles: ["participant"] });
  await createUser({ username: "feed-viewer", displayName: "Feed Viewer", roles: ["participant"] });

  await dbQuery(
    `INSERT INTO posts(author_id, body, status) VALUES ($1, 'visible item', 'visible'), ($1, 'hidden item', 'hidden')`,
    [authorId]
  );

  const { cookie } = await login(app, { username: "feed-viewer", password: "password123456" });
  const res = await app.inject({
    method: "GET",
    url: "/community/feed",
    headers: authHeaders(cookie)
  });
  assert.equal(res.statusCode, 200);
  const bodies = res.json().items.map((row) => row.body);
  assert.ok(bodies.includes("visible item"));
  assert.ok(!bodies.includes("hidden item"));
});

test("PUT /community/comments/:id allows author and moderator, rejects other users", async () => {
  const authorId = await createUser({ username: "comment-author", displayName: "Author", roles: ["participant"] });
  await createUser({ username: "comment-other", displayName: "Other", roles: ["participant"] });
  await createUser({ username: "comment-mod", displayName: "Mod", roles: ["moderator"] });

  const post = await dbQuery(
    "INSERT INTO posts(author_id, body, status) VALUES ($1, 'seed', 'visible') RETURNING id",
    [authorId]
  );
  const comment = await dbQuery(
    "INSERT INTO comments(post_id, author_id, body, status) VALUES ($1, $2, 'original', 'visible') RETURNING id",
    [post.rows[0].id, authorId]
  );
  const commentId = comment.rows[0].id;

  const author = await login(app, { username: "comment-author", password: "password123456" });
  const other = await login(app, { username: "comment-other", password: "password123456" });
  const mod = await login(app, { username: "comment-mod", password: "password123456" });

  const otherEdit = await app.inject({
    method: "PUT",
    url: `/community/comments/${commentId}`,
    headers: { ...authHeaders(other.cookie), "content-type": "application/json" },
    payload: { body: "hostile takeover" }
  });
  assert.equal(otherEdit.statusCode, 403);

  const authorEdit = await app.inject({
    method: "PUT",
    url: `/community/comments/${commentId}`,
    headers: { ...authHeaders(author.cookie), "content-type": "application/json" },
    payload: { body: "updated by author" }
  });
  assert.equal(authorEdit.statusCode, 200);
  assert.equal(authorEdit.json().comment.body, "updated by author");

  const modEdit = await app.inject({
    method: "PUT",
    url: `/community/comments/${commentId}`,
    headers: { ...authHeaders(mod.cookie), "content-type": "application/json" },
    payload: { body: "moderator correction" }
  });
  assert.equal(modEdit.statusCode, 200);
  assert.equal(modEdit.json().comment.body, "moderator correction");

  const notFound = await app.inject({
    method: "PUT",
    url: `/community/comments/00000000-0000-0000-0000-000000000000`,
    headers: { ...authHeaders(author.cookie), "content-type": "application/json" },
    payload: { body: "ghost" }
  });
  assert.equal(notFound.statusCode, 404);
});

test("GET /assets/my/list returns owner assets for participant and all for facilities admin", async () => {
  const ownerId = await createUser({ username: "asset-owner", displayName: "Asset Owner", roles: ["participant"] });
  const otherId = await createUser({ username: "asset-other", displayName: "Asset Other", roles: ["participant"] });
  await createUser({ username: "asset-admin", displayName: "Asset Admin", roles: ["facilities_admin"] });

  await dbQuery(
    `INSERT INTO assets(owner_id, storage_path, original_name, mime_type, size_bytes, sha256, copyright_notice, license_text, processing_status, publish_status)
     VALUES ($1, 'a/own.jpg', 'own.jpg', 'image/jpeg', 100, repeat('a', 64), 'c', 'l', 'queued', 'draft'),
            ($2, 'a/other.jpg', 'other.jpg', 'image/jpeg', 100, repeat('b', 64), 'c', 'l', 'queued', 'draft')`,
    [ownerId, otherId]
  );

  const owner = await login(app, { username: "asset-owner", password: "password123456" });
  const admin = await login(app, { username: "asset-admin", password: "password123456" });

  const ownerList = await app.inject({
    method: "GET",
    url: "/assets/my/list",
    headers: authHeaders(owner.cookie)
  });
  assert.equal(ownerList.statusCode, 200);
  const ownerItems = ownerList.json().items;
  assert.equal(ownerItems.length, 1);
  assert.equal(ownerItems[0].original_name, "own.jpg");

  const adminList = await app.inject({
    method: "GET",
    url: "/assets/my/list",
    headers: authHeaders(admin.cookie)
  });
  assert.equal(adminList.statusCode, 200);
  assert.equal(adminList.json().items.length, 2);
});

test("GET /auth/sessions returns the current user's active sessions", async () => {
  const userId = await createUser({ username: "sess-user", displayName: "Sess", roles: ["participant"] });
  const first = await login(app, { username: "sess-user", password: "password123456" });
  const second = await login(app, { username: "sess-user", password: "password123456" });

  const res = await app.inject({
    method: "GET",
    url: "/auth/sessions",
    headers: authHeaders(first.cookie)
  });
  assert.equal(res.statusCode, 200);
  const sessions = res.json().sessions;
  assert.ok(sessions.length >= 2);
  const ids = sessions.map((s) => s.id);
  assert.ok(ids.includes(first.cookie.split("=")[1]));
  assert.ok(ids.includes(second.cookie.split("=")[1]));

  const ownership = await dbQuery(
    "SELECT count(*)::int AS n FROM user_sessions WHERE user_id = $1",
    [userId]
  );
  assert.ok(ownership.rows[0].n >= 2);
});

test("GET /auth/users/:id/sessions is facilities-admin only and lists by user", async () => {
  const targetId = await createUser({ username: "target-user", displayName: "Target", roles: ["participant"] });
  await createUser({ username: "audit-admin", displayName: "Audit Admin", roles: ["facilities_admin"] });

  await login(app, { username: "target-user", password: "password123456" });
  const admin = await login(app, { username: "audit-admin", password: "password123456" });

  const target = await login(app, { username: "target-user", password: "password123456" });
  const forbidden = await app.inject({
    method: "GET",
    url: `/auth/users/${targetId}/sessions`,
    headers: authHeaders(target.cookie)
  });
  assert.equal(forbidden.statusCode, 403);

  const res = await app.inject({
    method: "GET",
    url: `/auth/users/${targetId}/sessions`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(res.statusCode, 200);
  const sessions = res.json().sessions;
  assert.ok(sessions.length >= 1);
  assert.ok(sessions.every((row) => row.user_id === targetId));
});

test("DELETE /auth/sessions/:id allows owner, facilities_admin, blocks unrelated users", async () => {
  const ownerId = await createUser({ username: "revoke-owner", displayName: "Owner", roles: ["participant"] });
  await createUser({ username: "revoke-admin", displayName: "Admin", roles: ["facilities_admin"] });
  await createUser({ username: "revoke-other", displayName: "Other", roles: ["participant"] });

  const owner = await login(app, { username: "revoke-owner", password: "password123456" });
  const targetSessionId = owner.cookie.split("=")[1];
  const owner2 = await login(app, { username: "revoke-owner", password: "password123456" });
  const admin = await login(app, { username: "revoke-admin", password: "password123456" });
  const other = await login(app, { username: "revoke-other", password: "password123456" });

  const forbidden = await app.inject({
    method: "DELETE",
    url: `/auth/sessions/${targetSessionId}`,
    headers: authHeaders(other.cookie)
  });
  assert.equal(forbidden.statusCode, 403);

  const ownerDelete = await app.inject({
    method: "DELETE",
    url: `/auth/sessions/${targetSessionId}`,
    headers: authHeaders(owner2.cookie)
  });
  assert.equal(ownerDelete.statusCode, 200);

  const revokedRow = await dbQuery(
    "SELECT revoked_at FROM user_sessions WHERE id = $1",
    [targetSessionId]
  );
  assert.ok(revokedRow.rows[0].revoked_at);

  const ownerSecondSession = owner2.cookie.split("=")[1];
  const adminDelete = await app.inject({
    method: "DELETE",
    url: `/auth/sessions/${ownerSecondSession}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(adminDelete.statusCode, 200);

  const notFound = await app.inject({
    method: "DELETE",
    url: `/auth/sessions/00000000-0000-0000-0000-000000000000`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(notFound.statusCode, 404);
});

test("PUT /search/admin/synonyms/:id updates pair and rejects duplicates", async () => {
  const adminId = await createUser({ username: "syn-admin", displayName: "Syn Admin", roles: ["facilities_admin"] });
  await createUser({ username: "syn-user", displayName: "Syn User", roles: ["participant"] });

  const existing = await dbQuery(
    `INSERT INTO synonyms(source_term, synonym_term, created_by, updated_by)
     VALUES ('alpha', 'beta', $1, $1), ('gamma', 'delta', $1, $1)
     RETURNING id, source_term, synonym_term`,
    [adminId]
  );
  const [first, second] = existing.rows;

  const admin = await login(app, { username: "syn-admin", password: "password123456" });
  const user = await login(app, { username: "syn-user", password: "password123456" });

  const forbidden = await app.inject({
    method: "PUT",
    url: `/search/admin/synonyms/${first.id}`,
    headers: { ...authHeaders(user.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "alpha", synonymTerm: "updated" }
  });
  assert.equal(forbidden.statusCode, 403);

  const updated = await app.inject({
    method: "PUT",
    url: `/search/admin/synonyms/${first.id}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "alpha", synonymTerm: "updated" }
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().item.synonym_term, "updated");

  const invalidPair = await app.inject({
    method: "PUT",
    url: `/search/admin/synonyms/${first.id}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "same", synonymTerm: "same" }
  });
  assert.equal(invalidPair.statusCode, 400);

  const duplicate = await app.inject({
    method: "PUT",
    url: `/search/admin/synonyms/${second.id}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "alpha", synonymTerm: "updated" }
  });
  assert.equal(duplicate.statusCode, 409);

  const missing = await app.inject({
    method: "PUT",
    url: `/search/admin/synonyms/00000000-0000-0000-0000-000000000000`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { sourceTerm: "x", synonymTerm: "y" }
  });
  assert.equal(missing.statusCode, 404);
});

test("POST /registration/team-advisor-bindings/:id/approve confirms team registration", async () => {
  const advisorId = await createUser({ username: "tab-advisor", displayName: "Advisor", roles: ["staff", "reviewer"] });
  const ownerId = await createUser({ username: "tab-owner", displayName: "Owner", roles: ["participant"] });
  const memberId = await createUser({ username: "tab-member", displayName: "Member", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId, name: "Approval Team" });
  await addTeamMember(teamId, memberId);
  const { sessionId } = await createClassAndSession();

  const owner = await login(app, { username: "tab-owner", password: "password123456" });

  const register = await app.inject({
    method: "POST",
    url: "/registration/team-register",
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: { teamId, sessionId, advisorId }
  });
  assert.equal(register.statusCode, 200);

  const reqRow = await dbQuery(
    `SELECT id FROM team_advisor_bind_requests
     WHERE advisor_id = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1`,
    [advisorId]
  );
  const bindId = reqRow.rows[0].id;

  const advisor = await login(app, { username: "tab-advisor", password: "password123456" });

  const approved = await app.inject({
    method: "POST",
    url: `/registration/team-advisor-bindings/${bindId}/approve`,
    headers: { ...authHeaders(advisor.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(approved.statusCode, 200);
  assert.equal(approved.json().ok, true);

  const statusRow = await dbQuery(
    `SELECT status::text AS status FROM team_registrations WHERE team_id = $1 AND session_id = $2`,
    [teamId, sessionId]
  );
  assert.equal(statusRow.rows[0].status, "confirmed");
});
