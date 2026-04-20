import { query } from "../../db.js";
import { canModerate, checkSensitiveTerms, enforceRateLimit } from "../../services/communityService.js";
import { uuidIdParamSchema, uuidStringSchema } from "../../validation/routeSchemas.js";

export function registerCommunityContentRoutes(app) {
  app.get("/feed", { preHandler: app.requireAuth }, async (request) => {
    const rows = await query(
      `SELECT p.id,
              p.author_id,
              p.body,
              p.status,
              p.created_at,
              author.display_name AS author_name,
               coalesce(lk.like_count, 0) AS like_count,
               coalesce(cm.comment_count, 0) AS comment_count,
               coalesce(fv.favorite_count, 0) AS favorite_count,
               exists(SELECT 1 FROM likes l2 WHERE l2.post_id = p.id AND l2.user_id = $1) AS liked_by_me,
               exists(SELECT 1 FROM favorites f2 WHERE f2.post_id = p.id AND f2.user_id = $1) AS favorited_by_me,
               exists(SELECT 1 FROM blocks b2 WHERE b2.blocker_id = $1 AND b2.blocked_id = p.author_id) AS blocked_by_me
        FROM posts p
       JOIN users author ON author.id = p.author_id
       LEFT JOIN (SELECT post_id, count(*)::int AS like_count FROM likes GROUP BY post_id) lk ON lk.post_id = p.id
       LEFT JOIN (SELECT post_id, count(*)::int AS comment_count FROM comments WHERE status = 'visible' GROUP BY post_id) cm ON cm.post_id = p.id
       LEFT JOIN (SELECT post_id, count(*)::int AS favorite_count FROM favorites GROUP BY post_id) fv ON fv.post_id = p.id
       WHERE p.status = 'visible'
         AND NOT EXISTS (
           SELECT 1 FROM blocks b
           WHERE (b.blocker_id = $1 AND b.blocked_id = p.author_id)
              OR (b.blocker_id = p.author_id AND b.blocked_id = $1)
         )
       ORDER BY p.created_at DESC
       LIMIT 100`,
      [request.currentUser.id]
    );
    return { items: rows.rows };
  });

  app.get("/posts/:id/comments", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request) => {
    const includeHidden = request.query?.includeHidden === "true";
    const canViewHidden = request.currentUser.roles.includes("moderator") || request.currentUser.roles.includes("reviewer");
    const allowAllStatuses = includeHidden && canViewHidden;

    const rows = await query(
      `SELECT c.id, c.author_id, c.body, c.status, c.created_at, u.display_name AS author_name
       FROM comments c
       JOIN users u ON u.id = c.author_id
       WHERE c.post_id = $1
         AND ($2::boolean = true OR c.status = 'visible')
       ORDER BY c.created_at ASC`,
      [request.params.id, allowAllStatuses]
    );
    return { items: rows.rows };
  });

  app.post("/posts", {
    preHandler: app.requireAuth,
    schema: { body: { type: "object", required: ["body"], properties: { body: { type: "string", minLength: 1, pattern: "\\S" } } } }
  }, async (request, reply) => {
    const { body } = request.body;
    const matches = await checkSensitiveTerms(body);
    if (matches.length) {
      return reply.code(422).send({ error: "SENSITIVE_TERMS_FOUND", terms: matches });
    }

    const created = await query("INSERT INTO posts(author_id, body, status) VALUES ($1, $2, 'visible') RETURNING *", [request.currentUser.id, body]);
    return reply.send({ post: created.rows[0] });
  });

  app.put("/posts/:id", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema,
      body: { type: "object", required: ["body"], properties: { body: { type: "string", minLength: 1, pattern: "\\S" } } }
    }
  }, async (request, reply) => {
    const { body } = request.body;
    const post = await query("SELECT id, author_id FROM posts WHERE id = $1", [request.params.id]);
    if (post.rowCount === 0) return reply.code(404).send({ error: "POST_NOT_FOUND" });
    if (post.rows[0].author_id !== request.currentUser.id && !canModerate(request.currentUser)) return reply.code(403).send({ error: "FORBIDDEN" });

    const matches = await checkSensitiveTerms(body);
    if (matches.length) return reply.code(422).send({ error: "SENSITIVE_TERMS_FOUND", terms: matches });

    const updated = await query("UPDATE posts SET body = $2, updated_at = now() WHERE id = $1 RETURNING *", [request.params.id, body]);
    return { post: updated.rows[0] };
  });

  app.delete("/posts/:id", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const post = await query("SELECT id, author_id FROM posts WHERE id = $1", [request.params.id]);
    if (post.rowCount === 0) return reply.code(404).send({ error: "POST_NOT_FOUND" });
    if (post.rows[0].author_id !== request.currentUser.id && !canModerate(request.currentUser)) return reply.code(403).send({ error: "FORBIDDEN" });
    await query("UPDATE posts SET status = 'hidden', updated_at = now() WHERE id = $1", [request.params.id]);
    return { ok: true };
  });

  app.post("/comments", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["postId", "body"],
        properties: { postId: uuidStringSchema, body: { type: "string", minLength: 1, pattern: "\\S" } }
      }
    }
  }, async (request, reply) => {
    const payload = request.body;
    try {
      await enforceRateLimit(app, "comment_create", request.currentUser.id);
    } catch {
      return reply.code(429).send({ error: "RATE_LIMITED", reasonCode: "MAX_6_COMMENTS_PER_MINUTE" });
    }

    const { body } = payload;
    const matches = await checkSensitiveTerms(body);
    if (matches.length) return reply.code(422).send({ error: "SENSITIVE_TERMS_FOUND", terms: matches });

    const created = await query(
      "INSERT INTO comments(post_id, author_id, body, status) VALUES ($1, $2, $3, 'visible') RETURNING *",
      [payload.postId, request.currentUser.id, body]
    );
    return reply.send({ comment: created.rows[0] });
  });

  app.put("/comments/:id", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema,
      body: { type: "object", required: ["body"], properties: { body: { type: "string", minLength: 1, pattern: "\\S" } } }
    }
  }, async (request, reply) => {
    const { body } = request.body;
    const comment = await query("SELECT id, author_id FROM comments WHERE id = $1", [request.params.id]);
    if (comment.rowCount === 0) return reply.code(404).send({ error: "COMMENT_NOT_FOUND" });
    if (comment.rows[0].author_id !== request.currentUser.id && !canModerate(request.currentUser)) return reply.code(403).send({ error: "FORBIDDEN" });

    const matches = await checkSensitiveTerms(body);
    if (matches.length) return reply.code(422).send({ error: "SENSITIVE_TERMS_FOUND", terms: matches });

    const updated = await query("UPDATE comments SET body = $2, updated_at = now() WHERE id = $1 RETURNING *", [request.params.id, body]);
    return { comment: updated.rows[0] };
  });

  app.delete("/comments/:id", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const comment = await query("SELECT id, author_id FROM comments WHERE id = $1", [request.params.id]);
    if (comment.rowCount === 0) return reply.code(404).send({ error: "COMMENT_NOT_FOUND" });
    if (comment.rows[0].author_id !== request.currentUser.id && !canModerate(request.currentUser)) return reply.code(403).send({ error: "FORBIDDEN" });
    await query("UPDATE comments SET status = 'hidden', updated_at = now() WHERE id = $1", [request.params.id]);
    return { ok: true };
  });
}
