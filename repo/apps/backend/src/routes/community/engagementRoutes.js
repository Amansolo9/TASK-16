import { query, withTx } from "../../db.js";
import { enforceRateLimit } from "../../services/communityService.js";
import { createBodyFieldTrimmer, createNotCurrentUserGuard } from "../../validation/requestValidation.js";
import { communityBlockBodySchema, communityLikeBodySchema, communityReportBodySchema, uuidStringSchema } from "../../validation/routeSchemas.js";

export function registerCommunityEngagementRoutes(app) {
  app.post("/likes", {
    preHandler: app.requireAuth,
    preValidation: [createBodyFieldTrimmer(["postId"])],
    schema: {
      body: communityLikeBodySchema
    }
  }, async (request, reply) => {
    const { postId } = request.body;

    try {
      await enforceRateLimit(app, "like_create", request.currentUser.id);
    } catch {
      return reply.code(429).send({ error: "RATE_LIMITED", reasonCode: "MAX_30_LIKES_PER_MINUTE" });
    }

    await query(
      `INSERT INTO likes(post_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [postId, request.currentUser.id]
    );

    return reply.send({ ok: true });
  });

  app.delete("/likes/:postId", {
    preHandler: app.requireAuth,
    schema: {
      params: {
        type: "object",
        required: ["postId"],
        properties: {
          postId: uuidStringSchema
        }
      }
    }
  }, async (request) => {
    await query(
      `DELETE FROM likes
       WHERE post_id = $1
         AND user_id = $2`,
      [request.params.postId, request.currentUser.id]
    );
    return { ok: true };
  });

  app.post("/favorites", {
    preHandler: app.requireAuth,
    preValidation: [createBodyFieldTrimmer(["postId"])],
    schema: {
      body: communityLikeBodySchema
    }
  }, async (request, reply) => {
    const { postId } = request.body;

    await query(
      `INSERT INTO favorites(post_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [postId, request.currentUser.id]
    );

    return reply.send({ ok: true });
  });

  app.delete("/favorites/:postId", {
    preHandler: app.requireAuth,
    schema: {
      params: {
        type: "object",
        required: ["postId"],
        properties: {
          postId: uuidStringSchema
        }
      }
    }
  }, async (request) => {
    await query(
      `DELETE FROM favorites
       WHERE post_id = $1
         AND user_id = $2`,
      [request.params.postId, request.currentUser.id]
    );
    return { ok: true };
  });

  app.post("/block", {
    preHandler: app.requireAuth,
    preValidation: [createBodyFieldTrimmer(["blockedUserId"]), createNotCurrentUserGuard("blockedUserId", "CANNOT_BLOCK_SELF")],
    schema: {
      body: communityBlockBodySchema
    }
  }, async (request, reply) => {
    const { blockedUserId } = request.body;

    await query(
      `INSERT INTO blocks(blocker_id, blocked_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [request.currentUser.id, blockedUserId]
    );
    return reply.send({ ok: true });
  });

  app.delete("/block/:blockedUserId", {
    preHandler: app.requireAuth,
    schema: {
      params: {
        type: "object",
        required: ["blockedUserId"],
        properties: {
          blockedUserId: uuidStringSchema
        }
      }
    }
  }, async (request) => {
    await query(
      `DELETE FROM blocks
       WHERE blocker_id = $1
         AND blocked_id = $2`,
      [request.currentUser.id, request.params.blockedUserId]
    );
    return { ok: true };
  });

  app.post("/reports", {
    preHandler: app.requireAuth,
    preValidation: [createBodyFieldTrimmer(["targetType", "targetId", "reason"])],
    schema: {
      body: communityReportBodySchema
    }
  }, async (request, reply) => {
    const { targetType, targetId, reason } = request.body;

    const targetResult = targetType === "post"
      ? await query("SELECT id FROM posts WHERE id = $1", [targetId])
      : await query("SELECT id FROM comments WHERE id = $1", [targetId]);
    if (targetResult.rowCount === 0) {
      return reply.code(404).send({ error: "REPORT_TARGET_NOT_FOUND" });
    }

    await withTx(async (client) => {
      await client.query(
        `INSERT INTO reports(target_type, target_id, reporter_id, reason)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [targetType, targetId, request.currentUser.id, reason]
      );

      const countResult = await client.query(
        `SELECT count(DISTINCT reporter_id)::int AS report_count
         FROM reports
         WHERE target_type = $1
           AND target_id = $2
           AND created_at >= now() - interval '24 hours'`,
        [targetType, targetId]
      );

      const reportCount = countResult.rows[0].report_count;
      if (reportCount >= 3) {
        await client.query(
          `INSERT INTO moderation_cases(target_type, target_id, status)
           VALUES ($1, $2, 'queued')
           ON CONFLICT (target_type, target_id) DO NOTHING`,
          [targetType, targetId]
        );
      }
    });

    return reply.send({ ok: true });
  });
}
