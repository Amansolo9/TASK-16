import { query } from "../../db.js";
import { isAdvisorCapable, isTeamOwnerOrManager } from "../../services/registrationEligibilityService.js";
import { uuidStringSchema } from "../../validation/routeSchemas.js";

export function registerBindingRequestRoutes(app) {
  app.post("/team-advisor-bindings/request", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["teamRegistrationId", "advisorId"],
        properties: {
          teamRegistrationId: uuidStringSchema,
          advisorId: uuidStringSchema
        }
      }
    }
  }, async (request, reply) => {
    const { teamRegistrationId, advisorId } = request.body || {};

    const capable = await isAdvisorCapable(advisorId);
    if (!capable) {
      return reply.code(400).send({ error: "ADVISOR_ROLE_REQUIRED" });
    }

    const registration = await query(
      `SELECT tr.id, tr.team_id, tr.status::text AS status
       FROM team_registrations tr
       WHERE tr.id = $1`,
      [teamRegistrationId]
    );
    if (registration.rowCount === 0) {
      return reply.code(404).send({ error: "TEAM_REGISTRATION_NOT_FOUND" });
    }
    if (registration.rows[0].status !== "pending_advisor") {
      return reply.code(409).send({ error: "TEAM_REGISTRATION_NOT_PENDING_ADVISOR" });
    }

    const allowed = await isTeamOwnerOrManager(registration.rows[0].team_id, request.currentUser.id);
    if (!allowed) {
      return reply.code(403).send({ error: "TEAM_UNAUTHORIZED_ACTOR" });
    }

    const req = await query(
      `INSERT INTO team_advisor_bind_requests(team_registration_id, advisor_id, requester_id, status)
       VALUES ($1, $2, $3, 'pending')
       ON CONFLICT (team_registration_id, advisor_id)
       DO UPDATE SET status = 'pending', review_note = NULL, reviewed_at = NULL
       RETURNING *`,
      [teamRegistrationId, advisorId, request.currentUser.id]
    );
    return { request: req.rows[0] };
  });

  app.post("/advisor-bindings/request", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["registrationId", "advisorId"],
        properties: {
          registrationId: uuidStringSchema,
          advisorId: uuidStringSchema
        }
      }
    }
  }, async (request, reply) => {
    const { registrationId, advisorId } = request.body || {};

    const registration = await query("SELECT user_id, status::text AS status FROM registrations WHERE id = $1", [registrationId]);
    if (registration.rowCount === 0) {
      return reply.code(404).send({ error: "REGISTRATION_NOT_FOUND" });
    }
    if (registration.rows[0].user_id !== request.currentUser.id) {
      return reply.code(403).send({ error: "FORBIDDEN" });
    }
    if (registration.rows[0].status !== "pending_advisor") {
      return reply.code(409).send({ error: "REGISTRATION_NOT_PENDING_ADVISOR" });
    }

    const capable = await isAdvisorCapable(advisorId);
    if (!capable) {
      return reply.code(400).send({ error: "ADVISOR_ROLE_REQUIRED" });
    }

    const req = await query(
      `INSERT INTO advisor_bind_requests(registration_id, advisor_id, requester_id, status)
       VALUES ($1, $2, $3, 'pending')
       ON CONFLICT (registration_id, advisor_id)
       DO UPDATE SET status = 'pending', review_note = NULL, reviewed_at = NULL
       RETURNING *`,
      [registrationId, advisorId, request.currentUser.id]
    );

    return reply.send({ request: req.rows[0] });
  });
}
