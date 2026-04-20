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
     ON CONFLICT (action_key)
     DO UPDATE SET
       limit_count = EXCLUDED.limit_count,
       window_seconds = EXCLUDED.window_seconds,
       enabled = true`
  );
});

test.after(async () => {
  await app.close();
});

test("comment and like endpoints enforce social anti-spam limits", async () => {
  await createUser({ username: "social-author", displayName: "Social Author", roles: ["participant"] });
  await createUser({ username: "social-actor", displayName: "Social Actor", roles: ["participant"] });

  const author = await login(app, { username: "social-author", password: "password123456" });
  const actor = await login(app, { username: "social-actor", password: "password123456" });

  const post = await app.inject({
    method: "POST",
    url: "/community/posts",
    headers: { ...authHeaders(author.cookie), "content-type": "application/json" },
    payload: { body: "Post for rate limiting" }
  });
  assert.equal(post.statusCode, 200);

  const postId = post.json().post.id;

  for (let i = 0; i < 6; i += 1) {
    const comment = await app.inject({
      method: "POST",
      url: "/community/comments",
      headers: { ...authHeaders(actor.cookie), "content-type": "application/json" },
      payload: { postId, body: `Comment ${i}` }
    });
    assert.equal(comment.statusCode, 200);
  }

  const blockedComment = await app.inject({
    method: "POST",
    url: "/community/comments",
    headers: { ...authHeaders(actor.cookie), "content-type": "application/json" },
    payload: { postId, body: "Comment over limit" }
  });
  assert.equal(blockedComment.statusCode, 429);
  assert.equal(blockedComment.json().reasonCode, "MAX_6_COMMENTS_PER_MINUTE");

  for (let i = 0; i < 30; i += 1) {
    const like = await app.inject({
      method: "POST",
      url: "/community/likes",
      headers: { ...authHeaders(actor.cookie), "content-type": "application/json" },
      payload: { postId }
    });
    assert.equal(like.statusCode, 200);
  }

  const blockedLike = await app.inject({
    method: "POST",
    url: "/community/likes",
    headers: { ...authHeaders(actor.cookie), "content-type": "application/json" },
    payload: { postId }
  });
  assert.equal(blockedLike.statusCode, 429);
  assert.equal(blockedLike.json().reasonCode, "MAX_30_LIKES_PER_MINUTE");
});
