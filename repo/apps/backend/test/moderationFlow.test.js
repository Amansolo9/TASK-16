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
  await dbQuery(
    `INSERT INTO rate_limit_policy(action_key, limit_count, window_seconds)
     VALUES ('comment_create', 6, 60), ('like_create', 30, 60)
     ON CONFLICT (action_key) DO UPDATE SET limit_count = EXCLUDED.limit_count, window_seconds = EXCLUDED.window_seconds`
  );
});

test.after(async () => {
  await app.close();
});

test("report aggregation routes content to moderation queue and action creates audit", async () => {
  const p1 = await createUser({ username: "m_p1", displayName: "P1", roles: ["participant"] });
  const p2 = await createUser({ username: "m_p2", displayName: "P2", roles: ["participant"] });
  const p3 = await createUser({ username: "m_p3", displayName: "P3", roles: ["participant"] });
  await createUser({ username: "mod", displayName: "Mod", roles: ["moderator"] });

  const p1Login = await login(app, { username: "m_p1", password: "password123456" });
  const postRes = await app.inject({
    method: "POST",
    url: "/community/posts",
    headers: { ...authHeaders(p1Login.cookie), "content-type": "application/json" },
    payload: { body: "Needs moderation" }
  });
  assert.equal(postRes.statusCode, 200);
  const postId = postRes.json().post.id;

  const p2Login = await login(app, { username: "m_p2", password: "password123456" });
  const p3Login = await login(app, { username: "m_p3", password: "password123456" });

  for (const cookie of [p1Login.cookie, p2Login.cookie, p3Login.cookie]) {
    const report = await app.inject({
      method: "POST",
      url: "/community/reports",
      headers: { ...authHeaders(cookie), "content-type": "application/json" },
      payload: { targetType: "post", targetId: postId, reason: "Spam" }
    });
    assert.equal(report.statusCode, 200);
  }

  const modLogin = await login(app, { username: "mod", password: "password123456" });
  const queue = await app.inject({ method: "GET", url: "/community/moderation/queue", headers: authHeaders(modLogin.cookie) });
  assert.equal(queue.statusCode, 200);
  assert.equal(queue.json().items.length, 1);
  const caseId = queue.json().items[0].id;

  const hide = await app.inject({
    method: "POST",
    url: `/community/moderation/${caseId}/action`,
    headers: { ...authHeaders(modLogin.cookie), "content-type": "application/json" },
    payload: { action: "hidden", note: "Policy violation" }
  });
  assert.equal(hide.statusCode, 200);

  const post = await dbQuery("SELECT status FROM posts WHERE id = $1", [postId]);
  assert.equal(post.rows[0].status, "hidden");

  const escalated = await app.inject({
    method: "POST",
    url: `/community/moderation/${caseId}/action`,
    headers: { ...authHeaders(modLogin.cookie), "content-type": "application/json" },
    payload: { action: "escalated", note: "Needs review" }
  });
  assert.equal(escalated.statusCode, 200);

  const stillHidden = await dbQuery("SELECT status FROM posts WHERE id = $1", [postId]);
  assert.equal(stillHidden.rows[0].status, "hidden");

  const audit = await dbQuery("SELECT count(*)::int AS n FROM moderation_actions WHERE case_id = $1", [caseId]);
  assert.equal(audit.rows[0].n >= 2, true);
  assert.ok(p1);
});

test("sensitive word filtering blocks posts/comments and hidden comments are not visible", async () => {
  await dbQuery("INSERT INTO sensitive_terms(term, is_active) VALUES ('bannedword', true)");
  await createUser({ username: "comm", displayName: "Comm", roles: ["participant"] });
  await createUser({ username: "mod2", displayName: "Mod2", roles: ["moderator"] });
  const loginRes = await login(app, { username: "comm", password: "password123456" });

  const badPost = await app.inject({
    method: "POST",
    url: "/community/posts",
    headers: { ...authHeaders(loginRes.cookie), "content-type": "application/json" },
    payload: { body: "contains bannedword" }
  });
  assert.equal(badPost.statusCode, 422);

  const goodPost = await app.inject({
    method: "POST",
    url: "/community/posts",
    headers: { ...authHeaders(loginRes.cookie), "content-type": "application/json" },
    payload: { body: "clean post" }
  });
  const postId = goodPost.json().post.id;

  const badComment = await app.inject({
    method: "POST",
    url: "/community/comments",
    headers: { ...authHeaders(loginRes.cookie), "content-type": "application/json" },
    payload: { postId, body: "comment bannedword" }
  });
  assert.equal(badComment.statusCode, 422);

  const commentInsert = await dbQuery(
    "INSERT INTO comments(post_id, author_id, body, status) SELECT $1, id, 'hidden comment', 'hidden' FROM users WHERE username = 'comm' RETURNING id",
    [postId]
  );
  assert.ok(commentInsert.rows[0].id);

  const comments = await app.inject({ method: "GET", url: `/community/posts/${postId}/comments`, headers: authHeaders(loginRes.cookie) });
  assert.equal(comments.statusCode, 200);
  assert.equal(comments.json().items.some((c) => c.status === "hidden"), false);
});

test("report validation restricts target type and requires existing target", async () => {
  await createUser({ username: "reporter", displayName: "Reporter", roles: ["participant"] });
  const reporter = await login(app, { username: "reporter", password: "password123456" });

  const invalidType = await app.inject({
    method: "POST",
    url: "/community/reports",
    headers: { ...authHeaders(reporter.cookie), "content-type": "application/json" },
    payload: { targetType: "room", targetId: "11111111-1111-1111-1111-111111111111", reason: "Bad target" }
  });
  assert.equal(invalidType.statusCode, 400);

  const missingTarget = await app.inject({
    method: "POST",
    url: "/community/reports",
    headers: { ...authHeaders(reporter.cookie), "content-type": "application/json" },
    payload: { targetType: "post", targetId: "11111111-1111-1111-1111-111111111111", reason: "Missing" }
  });
  assert.equal(missingTarget.statusCode, 404);
  assert.equal(missingTarget.json().error, "REPORT_TARGET_NOT_FOUND");
});
