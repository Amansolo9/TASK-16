import { query, withTx } from "../../db.js";
import { evaluateEligibility, isTeamOwnerOrManager, statusFromReasonCodes } from "../../services/registrationEligibilityService.js";
import { uuidIdParamSchema, uuidOrNullSchema, uuidStringSchema } from "../../validation/routeSchemas.js";

async function lockSessionAndGetQuota(client, sessionId) {
  const session = await client.query(
    `SELECT id, seat_quota
     FROM sessions
     WHERE id = $1
     FOR UPDATE`,
    [sessionId]
  );
  if (session.rowCount === 0) {
    const error = new Error("SESSION_NOT_FOUND");
    error.code = "SESSION_NOT_FOUND";
    throw error;
  }
  return session.rows[0].seat_quota;
}

async function countActiveSeats(client, sessionId) {
  const seatCount = await client.query(
    `SELECT (
        coalesce((SELECT count(*)::int FROM registrations WHERE session_id = $1 AND status IN ('pending_advisor', 'confirmed')), 0)
        +
        coalesce((
          SELECT sum(team_size)::int
          FROM (
            SELECT tr.id,
                   count(tm.user_id)::int AS team_size
            FROM team_registrations tr
            JOIN team_members tm ON tm.team_id = tr.team_id
            WHERE tr.session_id = $1
              AND tr.status IN ('pending_advisor', 'confirmed')
            GROUP BY tr.id
          ) sized
        ), 0)
      ) AS used_seats`,
    [sessionId]
  );
  return seatCount.rows[0].used_seats;
}

export function registerRegistrationLifecycleRoutes(app) {
  app.post("/registrations/:id/cancel", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const registration = await query(
      `SELECT id, user_id, status::text AS status
       FROM registrations
       WHERE id = $1`,
      [request.params.id]
    );
    if (registration.rowCount === 0) {
      return reply.code(404).send({ error: "REGISTRATION_NOT_FOUND" });
    }

    const row = registration.rows[0];
    if (row.user_id !== request.currentUser.id) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }
    if (!["pending_advisor", "confirmed"].includes(row.status)) {
      return reply.code(409).send({ error: "REGISTRATION_NOT_CANCELLABLE" });
    }

    await withTx(async (client) => {
      await client.query(
        `UPDATE registrations
         SET status = 'cancelled', updated_at = now()
         WHERE id = $1`,
        [request.params.id]
      );
      await client.query(
        `UPDATE advisor_bind_requests
         SET status = 'rejected',
             review_note = coalesce(review_note, 'Cancelled by registrant'),
             reviewed_at = coalesce(reviewed_at, now())
         WHERE registration_id = $1
           AND status = 'pending'`,
        [request.params.id]
      );
    });

    return { ok: true };
  });

  app.post("/team-registrations/:id/cancel", {
    preHandler: app.requireAuth,
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const registration = await query(
      `SELECT id, team_id, status::text AS status
       FROM team_registrations
       WHERE id = $1`,
      [request.params.id]
    );
    if (registration.rowCount === 0) {
      return reply.code(404).send({ error: "TEAM_REGISTRATION_NOT_FOUND" });
    }

    const row = registration.rows[0];
    const allowed = await isTeamOwnerOrManager(row.team_id, request.currentUser.id);
    if (!allowed) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }
    if (!["pending_advisor", "confirmed"].includes(row.status)) {
      return reply.code(409).send({ error: "TEAM_REGISTRATION_NOT_CANCELLABLE" });
    }

    await withTx(async (client) => {
      await client.query(
        `UPDATE team_registrations
         SET status = 'cancelled', updated_at = now()
         WHERE id = $1`,
        [request.params.id]
      );
      await client.query(
        `UPDATE team_advisor_bind_requests
         SET status = 'rejected',
             review_note = coalesce(review_note, 'Cancelled by team manager'),
             reviewed_at = coalesce(reviewed_at, now())
         WHERE team_registration_id = $1
           AND status = 'pending'`,
        [request.params.id]
      );
    });

    return { ok: true };
  });

  app.post("/eligibility-check", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["sessionId"],
        properties: {
          sessionId: uuidStringSchema,
          targetType: { type: "string", enum: ["individual", "team"] },
          teamId: uuidOrNullSchema,
          advisorId: uuidOrNullSchema
        }
      }
    }
  }, async (request) => {
    const { sessionId, targetType, teamId, advisorId } = request.body || {};
    return evaluateEligibility({ userId: request.currentUser.id, targetType, sessionId, teamId, advisorId });
  });

  app.post("/register", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["sessionId"],
        properties: {
          sessionId: uuidStringSchema,
          advisorId: uuidOrNullSchema
        }
      }
    }
  }, async (request, reply) => {
    const { sessionId, advisorId } = request.body || {};
    const userId = request.currentUser.id;

    const payload = await evaluateEligibility({ userId, targetType: "individual", sessionId, advisorId });
    if (!payload.eligible) {
      return reply.code(statusFromReasonCodes(payload.reasonCodes)).send(payload);
    }

    let registration;
    try {
      registration = await withTx(async (client) => {
        const seatQuota = await lockSessionAndGetQuota(client, sessionId);
        const usedSeats = await countActiveSeats(client, sessionId);
        if (usedSeats >= seatQuota) {
          const error = new Error("SEAT_QUOTA_REACHED");
          error.code = "SEAT_QUOTA_REACHED";
          throw error;
        }

        const inserted = await client.query(
          `INSERT INTO registrations(user_id, session_id, status)
           VALUES ($1, $2, 'pending_advisor')
           RETURNING id, status`,
          [userId, sessionId]
        );
        if (advisorId) {
          await client.query(
            `INSERT INTO advisor_bind_requests(registration_id, advisor_id, requester_id, status)
             VALUES ($1, $2, $3, 'pending')
             ON CONFLICT (registration_id, advisor_id)
             DO UPDATE SET status = 'pending', review_note = NULL, reviewed_at = NULL`,
            [inserted.rows[0].id, advisorId, userId]
          );
        }
        return inserted.rows[0];
      });
    } catch (error) {
      if (error.code === "SEAT_QUOTA_REACHED") {
        return reply.code(409).send({ eligible: false, reasonCodes: ["SEAT_QUOTA_REACHED"] });
      }
      if (error.code === "23505") {
        return reply.code(409).send({ eligible: false, reasonCodes: ["DUPLICATE_REGISTRATION"] });
      }
      throw error;
    }

    return reply.send({ registration });
  });

  app.post("/team-register", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["teamId", "sessionId"],
        properties: {
          teamId: uuidStringSchema,
          sessionId: uuidStringSchema,
          advisorId: uuidOrNullSchema
        }
      }
    }
  }, async (request, reply) => {
    const { teamId, sessionId, advisorId } = request.body || {};
    const payload = await evaluateEligibility({
      userId: request.currentUser.id,
      targetType: "team",
      teamId,
      sessionId,
      advisorId
    });
    if (!payload.eligible) {
      return reply.code(statusFromReasonCodes(payload.reasonCodes)).send(payload);
    }

    try {
      const registration = await withTx(async (client) => {
        const seatQuota = await lockSessionAndGetQuota(client, sessionId);
        const memberCountRes = await client.query(
          `SELECT count(*)::int AS member_count
           FROM team_members
           WHERE team_id = $1`,
          [teamId]
        );
        const requestedSeats = memberCountRes.rows[0].member_count;
        const usedSeats = await countActiveSeats(client, sessionId);
        if (usedSeats + requestedSeats > seatQuota) {
          const error = new Error("TEAM_SEAT_QUOTA_REACHED");
          error.code = "TEAM_SEAT_QUOTA_REACHED";
          throw error;
        }

        const inserted = await client.query(
          `INSERT INTO team_registrations(team_id, session_id, requested_by, status)
           VALUES ($1, $2, $3, 'pending_advisor')
           RETURNING id, status`,
          [teamId, sessionId, request.currentUser.id]
        );

        if (advisorId) {
          await client.query(
            `INSERT INTO team_advisor_bind_requests(team_registration_id, advisor_id, requester_id, status)
             VALUES ($1, $2, $3, 'pending')`,
            [inserted.rows[0].id, advisorId, request.currentUser.id]
          );
        }

        return inserted.rows[0];
      });

      return { registration };
    } catch (error) {
      if (error.code === "TEAM_SEAT_QUOTA_REACHED") {
        return reply.code(409).send({ eligible: false, reasonCodes: ["TEAM_SEAT_QUOTA_REACHED"] });
      }
      if (error.code === "23505") {
        return reply.code(409).send({ error: "TEAM_DUPLICATE_REGISTRATION" });
      }
      throw error;
    }
  });
}
