import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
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

test("facilities mutating endpoints enforce authorization and conflicts", async () => {
  await createUser({ username: "fac-op-admin", displayName: "Facilities Admin", roles: ["facilities_admin"] });
  await createUser({ username: "fac-op-user", displayName: "Facilities User", roles: ["participant"] });

  const admin = await login(app, { username: "fac-op-admin", password: "password123456" });
  const user = await login(app, { username: "fac-op-user", password: "password123456" });

  const roomCreate = await app.inject({
    method: "POST",
    url: "/facilities/rooms",
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: {
      buildingCode: "BLD-Z",
      floorCode: "F1",
      roomCode: "Z101",
      capacity: 20
    }
  });
  assert.equal(roomCreate.statusCode, 200);
  const roomId = roomCreate.json().room.id;

  const model = await createClassAndSession({ buildingCode: "BLD-Z" });
  await dbQuery("UPDATE sessions SET room_id = $2 WHERE id = $1", [model.sessionId, roomId]);

  const blockedDelete = await app.inject({
    method: "DELETE",
    url: `/facilities/rooms/${roomId}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(blockedDelete.statusCode, 409);
  assert.equal(blockedDelete.json().error, "ROOM_IN_USE");

  const classUpdateForbidden = await app.inject({
    method: "PUT",
    url: `/facilities/classes/${model.classId}`,
    headers: { ...authHeaders(user.cookie), "content-type": "application/json" },
    payload: { title: "No Access" }
  });
  assert.equal(classUpdateForbidden.statusCode, 403);

  const classUpdate = await app.inject({
    method: "PUT",
    url: `/facilities/classes/${model.classId}`,
    headers: { ...authHeaders(admin.cookie), "content-type": "application/json" },
    payload: { title: "Updated Class Title" }
  });
  assert.equal(classUpdate.statusCode, 200);
  assert.equal(classUpdate.json().classItem.title, "Updated Class Title");

  await dbQuery("INSERT INTO registrations(user_id, session_id, status) SELECT id, $1, 'confirmed' FROM users WHERE username = 'fac-op-user'", [model.sessionId]);

  const sessionDeleteConflict = await app.inject({
    method: "DELETE",
    url: `/facilities/sessions/${model.sessionId}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(sessionDeleteConflict.statusCode, 409);
  assert.equal(sessionDeleteConflict.json().error, "SESSION_HAS_ACTIVE_REGISTRATIONS");

  await dbQuery("UPDATE registrations SET status = 'cancelled' WHERE session_id = $1", [model.sessionId]);

  const sessionDelete = await app.inject({
    method: "DELETE",
    url: `/facilities/sessions/${model.sessionId}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(sessionDelete.statusCode, 200);

  const classDelete = await app.inject({
    method: "DELETE",
    url: `/facilities/classes/${model.classId}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(classDelete.statusCode, 200);
});

test("registration cancellation supports object-level access rules", async () => {
  const ownerId = await createUser({ username: "reg-owner", displayName: "Reg Owner", roles: ["participant"] });
  const memberId = await createUser({ username: "reg-member", displayName: "Reg Member", roles: ["participant"] });
  await createUser({ username: "reg-outsider", displayName: "Reg Outsider", roles: ["participant"] });
  const teamId = await createTeamWithOwner({ ownerId, name: "Gamma Team" });
  await addTeamMember(teamId, memberId, "member");

  const { sessionId } = await createClassAndSession();

  const owner = await login(app, { username: "reg-owner", password: "password123456" });
  const member = await login(app, { username: "reg-member", password: "password123456" });
  const outsider = await login(app, { username: "reg-outsider", password: "password123456" });

  const registerRes = await app.inject({
    method: "POST",
    url: "/registration/register",
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: { sessionId }
  });
  assert.equal(registerRes.statusCode, 200);
  const registrationId = registerRes.json().registration.id;

  const forbiddenCancel = await app.inject({
    method: "POST",
    url: `/registration/registrations/${registrationId}/cancel`,
    headers: { ...authHeaders(outsider.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(forbiddenCancel.statusCode, 403);

  const cancelled = await app.inject({
    method: "POST",
    url: `/registration/registrations/${registrationId}/cancel`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(cancelled.statusCode, 200);

  const duplicateCancel = await app.inject({
    method: "POST",
    url: `/registration/registrations/${registrationId}/cancel`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(duplicateCancel.statusCode, 409);

  const teamRegister = await app.inject({
    method: "POST",
    url: "/registration/team-register",
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: { teamId, sessionId }
  });
  assert.equal(teamRegister.statusCode, 200);
  const teamRegistrationId = teamRegister.json().registration.id;

  const memberForbidden = await app.inject({
    method: "POST",
    url: `/registration/team-registrations/${teamRegistrationId}/cancel`,
    headers: { ...authHeaders(member.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(memberForbidden.statusCode, 403);

  const ownerCancel = await app.inject({
    method: "POST",
    url: `/registration/team-registrations/${teamRegistrationId}/cancel`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(ownerCancel.statusCode, 200);
});

test("community update/delete and undo interactions work with RBAC", async () => {
  const authorId = await createUser({ username: "comm-author", displayName: "Author", roles: ["participant"] });
  const otherId = await createUser({ username: "comm-other", displayName: "Other", roles: ["participant"] });
  await createUser({ username: "comm-mod", displayName: "Moderator", roles: ["moderator"] });

  const author = await login(app, { username: "comm-author", password: "password123456" });
  const other = await login(app, { username: "comm-other", password: "password123456" });
  const moderator = await login(app, { username: "comm-mod", password: "password123456" });

  const postRes = await app.inject({
    method: "POST",
    url: "/community/posts",
    headers: { ...authHeaders(author.cookie), "content-type": "application/json" },
    payload: { body: "Original post body" }
  });
  assert.equal(postRes.statusCode, 200);
  const postId = postRes.json().post.id;

  const commentRes = await app.inject({
    method: "POST",
    url: "/community/comments",
    headers: { ...authHeaders(author.cookie), "content-type": "application/json" },
    payload: { postId, body: "Original comment" }
  });
  assert.equal(commentRes.statusCode, 200);
  const commentId = commentRes.json().comment.id;

  const forbiddenEdit = await app.inject({
    method: "PUT",
    url: `/community/posts/${postId}`,
    headers: { ...authHeaders(other.cookie), "content-type": "application/json" },
    payload: { body: "Should fail" }
  });
  assert.equal(forbiddenEdit.statusCode, 403);

  const postEdit = await app.inject({
    method: "PUT",
    url: `/community/posts/${postId}`,
    headers: { ...authHeaders(author.cookie), "content-type": "application/json" },
    payload: { body: "Updated post body" }
  });
  assert.equal(postEdit.statusCode, 200);
  assert.equal(postEdit.json().post.body, "Updated post body");

  await app.inject({
    method: "POST",
    url: "/community/likes",
    headers: { ...authHeaders(other.cookie), "content-type": "application/json" },
    payload: { postId }
  });
  await app.inject({
    method: "POST",
    url: "/community/favorites",
    headers: { ...authHeaders(other.cookie), "content-type": "application/json" },
    payload: { postId }
  });
  await app.inject({
    method: "POST",
    url: "/community/block",
    headers: { ...authHeaders(other.cookie), "content-type": "application/json" },
    payload: { blockedUserId: authorId }
  });

  const unlike = await app.inject({ method: "DELETE", url: `/community/likes/${postId}`, headers: authHeaders(other.cookie) });
  const unfavorite = await app.inject({ method: "DELETE", url: `/community/favorites/${postId}`, headers: authHeaders(other.cookie) });
  const unblock = await app.inject({ method: "DELETE", url: `/community/block/${authorId}`, headers: authHeaders(other.cookie) });
  assert.equal(unlike.statusCode, 200);
  assert.equal(unfavorite.statusCode, 200);
  assert.equal(unblock.statusCode, 200);

  const counts = await dbQuery(
    `SELECT
      (SELECT count(*)::int FROM likes WHERE post_id = $1 AND user_id = $2) AS likes_count,
      (SELECT count(*)::int FROM favorites WHERE post_id = $1 AND user_id = $2) AS favorites_count,
      (SELECT count(*)::int FROM blocks WHERE blocker_id = $2 AND blocked_id = $3) AS blocks_count`,
    [postId, otherId, authorId]
  );
  assert.equal(counts.rows[0].likes_count, 0);
  assert.equal(counts.rows[0].favorites_count, 0);
  assert.equal(counts.rows[0].blocks_count, 0);

  const commentDeleteForbidden = await app.inject({
    method: "DELETE",
    url: `/community/comments/${commentId}`,
    headers: authHeaders(other.cookie)
  });
  assert.equal(commentDeleteForbidden.statusCode, 403);

  const commentDelete = await app.inject({
    method: "DELETE",
    url: `/community/comments/${commentId}`,
    headers: authHeaders(author.cookie)
  });
  assert.equal(commentDelete.statusCode, 200);

  const postDeleteByModerator = await app.inject({
    method: "DELETE",
    url: `/community/posts/${postId}`,
    headers: authHeaders(moderator.cookie)
  });
  assert.equal(postDeleteByModerator.statusCode, 200);
});

test("assets metadata update, unpublish, and delete enforce object ownership", async () => {
  const ownerId = await createUser({ username: "asset-mut-owner", displayName: "Owner", roles: ["participant"] });
  await createUser({ username: "asset-mut-other", displayName: "Other", roles: ["participant"] });
  await createUser({ username: "asset-mut-admin", displayName: "Admin", roles: ["facilities_admin"] });

  const owner = await login(app, { username: "asset-mut-owner", password: "password123456" });
  const other = await login(app, { username: "asset-mut-other", password: "password123456" });
  const admin = await login(app, { username: "asset-mut-admin", password: "password123456" });

  const asset = await dbQuery(
    `INSERT INTO assets(
      owner_id,
      storage_path,
      original_name,
      mime_type,
      sha256,
      size_bytes,
      copyright_notice,
      license_text,
      processing_status,
      publish_status,
      published_at,
      published_by
    ) VALUES (
      $1, 'original/mutate.jpg', 'mutate.jpg', 'image/jpeg', $2, 1024,
      'owner-copyright', 'owner-license', 'ready', 'published', now(), $1
    ) RETURNING id`,
    [ownerId, crypto.randomUUID().replaceAll("-", "")]
  );
  const assetId = asset.rows[0].id;

  const forbiddenMeta = await app.inject({
    method: "PUT",
    url: `/assets/${assetId}/metadata`,
    headers: { ...authHeaders(other.cookie), "content-type": "application/json" },
    payload: { originalName: "new-name.jpg" }
  });
  assert.equal(forbiddenMeta.statusCode, 403);

  const metadataUpdate = await app.inject({
    method: "PUT",
    url: `/assets/${assetId}/metadata`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: { originalName: "renamed.jpg", licenseText: "cc-by-4" }
  });
  assert.equal(metadataUpdate.statusCode, 200);
  assert.equal(metadataUpdate.json().asset.original_name, "renamed.jpg");

  const unpublish = await app.inject({
    method: "POST",
    url: `/assets/${assetId}/unpublish`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(unpublish.statusCode, 200);
  assert.equal(unpublish.json().publishStatus, "draft");

  const forbiddenDelete = await app.inject({
    method: "DELETE",
    url: `/assets/${assetId}`,
    headers: authHeaders(other.cookie)
  });
  assert.equal(forbiddenDelete.statusCode, 403);

  const adminDelete = await app.inject({
    method: "DELETE",
    url: `/assets/${assetId}`,
    headers: authHeaders(admin.cookie)
  });
  assert.equal(adminDelete.statusCode, 200);

  const removed = await dbQuery("SELECT 1 FROM assets WHERE id = $1", [assetId]);
  assert.equal(removed.rowCount, 0);
});

test("security ledger annotations require authorized reviewer roles", async () => {
  const participantId = await createUser({ username: "annot-part", displayName: "Annot Target", roles: ["participant"] });
  await createUser({ username: "annot-officer", displayName: "Annot Officer", roles: ["security_officer"] });
  await createUser({ username: "annot-user", displayName: "Annot User", roles: ["participant"] });
  const { sessionId } = await createClassAndSession({ startsAt: new Date(Date.now() - 15 * 60 * 1000), endsAt: new Date(Date.now() + 45 * 60 * 1000) });

  const ledger = await dbQuery(
    `INSERT INTO checkin_ledger(user_id, session_id, building_code, checkin_at)
     VALUES ($1, $2, 'BLD-A', now())
     RETURNING id`,
    [participantId, sessionId]
  );
  const ledgerId = ledger.rows[0].id;

  const officer = await login(app, { username: "annot-officer", password: "password123456" });
  const plainUser = await login(app, { username: "annot-user", password: "password123456" });

  const forbidden = await app.inject({
    method: "POST",
    url: `/security/ledger/${ledgerId}/annotate`,
    headers: { ...authHeaders(plainUser.cookie), "content-type": "application/json" },
    payload: { note: "Needs review" }
  });
  assert.equal(forbidden.statusCode, 403);

  const badRequest = await app.inject({
    method: "POST",
    url: `/security/ledger/${ledgerId}/annotate`,
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { note: "x" }
  });
  assert.equal(badRequest.statusCode, 400);

  const notFound = await app.inject({
    method: "POST",
    url: `/security/ledger/${crypto.randomUUID()}/annotate`,
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { note: "Missing ledger" }
  });
  assert.equal(notFound.statusCode, 404);

  const annotated = await app.inject({
    method: "POST",
    url: `/security/ledger/${ledgerId}/annotate`,
    headers: { ...authHeaders(officer.cookie), "content-type": "application/json" },
    payload: { note: "Badge mismatch reviewed", tags: ["manual_review"] }
  });
  assert.equal(annotated.statusCode, 200);
  assert.equal(annotated.json().annotation.exception_type, "ledger_annotation");

  const db = await dbQuery(
    `SELECT details
     FROM entry_exceptions
     WHERE ledger_id = $1
       AND exception_type = 'ledger_annotation'`,
    [ledgerId]
  );
  assert.equal(db.rowCount, 1);
  assert.equal(db.rows[0].details.note, "Badge mismatch reviewed");
});
