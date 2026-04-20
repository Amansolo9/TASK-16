import { query, withTx } from "../../db.js";

export function registerCommunityModerationRoutes(app) {
  app.get("/moderation/queue", { preHandler: app.requireRoles(["moderator"]) }, async () => {
    const rows = await query(
      `SELECT mc.id,
              mc.target_type,
              mc.target_id,
              mc.status,
              mc.created_at,
              coalesce(r.report_count, 0) AS report_count,
              CASE
                WHEN mc.target_type = 'post' THEN p.body
                WHEN mc.target_type = 'comment' THEN c.body
                ELSE NULL
              END AS content_preview,
              CASE
                WHEN mc.target_type = 'post' THEN pu.display_name
                WHEN mc.target_type = 'comment' THEN cu.display_name
                ELSE NULL
              END AS content_author
       FROM moderation_cases mc
       LEFT JOIN (
         SELECT target_type, target_id, count(*)::int AS report_count
         FROM reports
         GROUP BY target_type, target_id
       ) r ON r.target_type = mc.target_type AND r.target_id = mc.target_id
       LEFT JOIN posts p ON mc.target_type = 'post' AND p.id = mc.target_id
       LEFT JOIN users pu ON pu.id = p.author_id
       LEFT JOIN comments c ON mc.target_type = 'comment' AND c.id = mc.target_id
       LEFT JOIN users cu ON cu.id = c.author_id
       WHERE mc.status IN ('queued', 'escalated')
       ORDER BY mc.created_at ASC`
    );
    return { items: rows.rows };
  });

  app.post("/moderation/:caseId/action", {
    preHandler: app.requireRoles(["moderator"]),
    schema: {
      body: {
        type: "object",
        required: ["action"],
        properties: {
          action: { type: "string", enum: ["hidden", "restored", "escalated"] },
          note: { type: "string" }
        }
      }
    }
  }, async (request, reply) => {
    const { caseId } = request.params;
    const { action, note } = request.body || {};

    try {
      await withTx(async (client) => {
        const caseResult = await client.query("SELECT * FROM moderation_cases WHERE id = $1", [caseId]);
        if (caseResult.rowCount === 0) {
          throw new Error("CASE_NOT_FOUND");
        }

        const moderationCase = caseResult.rows[0];
        await client.query(
          "UPDATE moderation_cases SET status = $2, updated_at = now() WHERE id = $1",
          [caseId, action]
        );

        if (moderationCase.target_type === "post") {
          const postStatus = action === "hidden" ? "hidden" : action === "restored" ? "visible" : null;
          if (postStatus) {
            await client.query("UPDATE posts SET status = $2, updated_at = now() WHERE id = $1", [moderationCase.target_id, postStatus]);
          }
        }
        if (moderationCase.target_type === "comment") {
          const commentStatus = action === "hidden" ? "hidden" : action === "restored" ? "visible" : null;
          if (commentStatus) {
            await client.query("UPDATE comments SET status = $2, updated_at = now() WHERE id = $1", [moderationCase.target_id, commentStatus]);
          }
        }

        await client.query(
          `INSERT INTO moderation_actions(case_id, moderator_id, action, note)
           VALUES ($1, $2, $3, $4)`,
          [caseId, request.currentUser.id, action, note || null]
        );
      });
    } catch (error) {
      if (error.message === "CASE_NOT_FOUND") {
        return reply.code(404).send({ error: "CASE_NOT_FOUND" });
      }
      throw error;
    }

    return reply.send({ ok: true });
  });
}
