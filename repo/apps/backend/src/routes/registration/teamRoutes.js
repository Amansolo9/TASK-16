import { query, withTx } from "../../db.js";
import { isTeamMember, isTeamOwnerOrManager } from "../../services/registrationEligibilityService.js";
import { getBody, nonEmptyString } from "../../validation/requestValidation.js";

export function registerTeamRoutes(app) {
  app.get("/directory", {
    preHandler: app.requireAuth,
    schema: {
      querystring: {
        type: "object",
        properties: {
          teamId: { type: "string" },
          query: { type: "string" }
        }
      }
    }
  }, async (request, reply) => {
    const qText = nonEmptyString(request.query?.query);
    const teamId = nonEmptyString(request.query?.teamId);

    if (!teamId) {
      return reply.code(400).send({ error: "TEAM_ID_REQUIRED" });
    }
    if (!qText || qText.length < 2) {
      return reply.code(400).send({ error: "QUERY_TOO_SHORT" });
    }

    const isMember = await isTeamMember(teamId, request.currentUser.id);
    if (!isMember) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }

    const rateKey = `rl:directory_lookup:${request.currentUser.id}`;
    const lookupCount = await app.redis.incr(rateKey);
    if (lookupCount === 1) {
      await app.redis.expire(rateKey, 60);
    }
    if (lookupCount > 20) {
      return reply.code(429).send({ error: "RATE_LIMITED" });
    }
    if (lookupCount > 10) {
      request.log.warn({
        actorUserId: request.currentUser.id,
        teamId,
        lookupCount,
        queryLength: qText.length
      }, "high-volume directory lookup pattern");
    }

    const normalizedQuery = qText.toLowerCase().slice(0, 64);
    const queryKey = `rl:directory_lookup_query:${request.currentUser.id}:${teamId}:${normalizedQuery}`;
    const querySeenCount = await app.redis.incr(queryKey);
    if (querySeenCount === 1) {
      await app.redis.expire(queryKey, 60);
      const uniqueKey = `rl:directory_lookup_unique:${request.currentUser.id}:${teamId}`;
      const uniqueCount = await app.redis.incr(uniqueKey);
      if (uniqueCount === 1) {
        await app.redis.expire(uniqueKey, 60);
      }
      if (uniqueCount > 8) {
        request.log.warn({ actorUserId: request.currentUser.id, teamId, uniqueCount }, "directory enumeration guard triggered");
        return reply.code(429).send({ error: "DIRECTORY_ENUMERATION_GUARD" });
      }
    }

    const q = `%${qText}%`;
    const rows = await query(
      `SELECT u.id,
              u.display_name AS display_name
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE (u.username ILIKE $1 OR u.display_name ILIKE $1)
         AND u.account_status = 'active'
         AND r.role_key = 'participant'
          AND NOT EXISTS (
            SELECT 1
            FROM team_members tm
            WHERE tm.team_id = $2
              AND tm.user_id = u.id
          )
       GROUP BY u.id, u.display_name
       ORDER BY u.display_name ASC
       LIMIT 15`,
      [q, teamId]
    );
    return { items: rows.rows };
  });

  app.get("/teams/my", { preHandler: app.requireAuth }, async (request) => {
    const rows = await query(
      `SELECT t.id, t.name, tm.role, t.created_at
       FROM team_members tm
       JOIN teams t ON t.id = tm.team_id
       WHERE tm.user_id = $1
       ORDER BY t.created_at DESC`,
      [request.currentUser.id]
    );
    return { items: rows.rows };
  });

  app.get("/team-invites/my", { preHandler: app.requireAuth }, async (request) => {
    const rows = await query(
      `SELECT ti.id, ti.team_id, ti.status, ti.created_at, t.name AS team_name, inviter.display_name AS invited_by_name
       FROM team_invites ti
       JOIN teams t ON t.id = ti.team_id
       JOIN users inviter ON inviter.id = ti.invited_by
       WHERE ti.invited_user_id = $1
       ORDER BY ti.created_at DESC`,
      [request.currentUser.id]
    );
    return { items: rows.rows };
  });

  app.post("/teams", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 }
        }
      }
    }
  }, async (request, reply) => {
    const name = nonEmptyString(getBody(request).name);

    const team = await withTx(async (client) => {
      const created = await client.query(
        "INSERT INTO teams(name, created_by) VALUES ($1, $2) RETURNING *",
        [name, request.currentUser.id]
      );
      await client.query(
        "INSERT INTO team_members(team_id, user_id, role) VALUES ($1, $2, 'owner')",
        [created.rows[0].id, request.currentUser.id]
      );
      return created.rows[0];
    });

    return reply.send({ team });
  });

  app.post("/teams/:teamId/invite", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["invitedUserId"],
        properties: {
          invitedUserId: { type: "string", minLength: 1 }
        }
      }
    }
  }, async (request, reply) => {
    const { teamId } = request.params;
    const invitedUserId = nonEmptyString(getBody(request).invitedUserId);

    const canManage = await isTeamOwnerOrManager(teamId, request.currentUser.id);
    if (!canManage) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }

    const invite = await query(
      `INSERT INTO team_invites(team_id, invited_user_id, invited_by, status)
       VALUES ($1, $2, $3, 'pending')
       ON CONFLICT (team_id, invited_user_id)
       DO UPDATE SET status = 'pending', invited_by = EXCLUDED.invited_by, created_at = now()
       RETURNING *`,
      [teamId, invitedUserId, request.currentUser.id]
    );

    return reply.send({ invite: invite.rows[0] });
  });

  app.get("/teams/:teamId/invites", { preHandler: app.requireAuth }, async (request, reply) => {
    const { teamId } = request.params;
    const isMember = await isTeamMember(teamId, request.currentUser.id);
    if (!isMember) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }

    const rows = await query(
      `SELECT ti.id,
              ti.team_id,
              ti.invited_user_id,
              ti.status,
              ti.created_at,
              u.display_name AS invited_display_name
       FROM team_invites ti
       JOIN users u ON u.id = ti.invited_user_id
       WHERE ti.team_id = $1
       ORDER BY ti.created_at DESC`,
      [teamId]
    );
    return { items: rows.rows };
  });

  app.delete("/teams/:teamId/invites/:inviteId", { preHandler: app.requireAuth }, async (request, reply) => {
    const { teamId, inviteId } = request.params;
    const canManage = await isTeamOwnerOrManager(teamId, request.currentUser.id);
    if (!canManage) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }

    const updated = await query(
      `UPDATE team_invites
       SET status = 'cancelled'
       WHERE id = $1
         AND team_id = $2
       RETURNING id`,
      [inviteId, teamId]
    );
    if (updated.rowCount === 0) {
      return reply.code(404).send({ error: "INVITE_NOT_FOUND" });
    }
    return { ok: true };
  });

  app.post("/teams/invites/:inviteId/accept", { preHandler: app.requireAuth }, async (request, reply) => {
    const { inviteId } = request.params;
    let accepted;
    try {
      accepted = await withTx(async (client) => {
        const invite = await client.query(
          "SELECT * FROM team_invites WHERE id = $1 AND status = 'pending'",
          [inviteId]
        );
        if (invite.rowCount === 0) {
          return null;
        }
        if (invite.rows[0].invited_user_id !== request.currentUser.id) {
          throw new Error("FORBIDDEN");
        }

        await client.query("UPDATE team_invites SET status = 'accepted' WHERE id = $1", [inviteId]);
        await client.query(
          `INSERT INTO team_members(team_id, user_id, role)
           VALUES ($1, $2, 'member')
           ON CONFLICT DO NOTHING`,
          [invite.rows[0].team_id, request.currentUser.id]
        );
        return invite.rows[0];
      });
    } catch (error) {
      if (error.message === "FORBIDDEN") {
        return reply.code(403).send({ error: "FORBIDDEN" });
      }
      throw error;
    }

    if (!accepted) {
      return reply.code(404).send({ error: "INVITE_NOT_FOUND" });
    }

    return reply.send({ ok: true });
  });
}
