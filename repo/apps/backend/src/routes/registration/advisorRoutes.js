import { query, withTx } from "../../db.js";
import { uuidIdParamSchema } from "../../validation/routeSchemas.js";

async function resolveIndividualBinding({ bindId, advisorId, action, reason }) {
  return withTx(async (client) => {
    const reqRow = await client.query(
      `SELECT id, registration_id, advisor_id
       FROM advisor_bind_requests
       WHERE id = $1 AND status = 'pending'
       FOR UPDATE`,
      [bindId]
    );
    if (reqRow.rowCount === 0) {
      return { error: "BINDING_NOT_FOUND", status: 404 };
    }
    if (reqRow.rows[0].advisor_id !== advisorId) {
      return { error: "FORBIDDEN", status: 403 };
    }

    const registrationStatus = action === "approve" ? "confirmed" : "rejected";
    const registrationRes = await client.query(
      `UPDATE registrations
       SET status = $2::registration_status, updated_at = now()
       WHERE id = $1
         AND status = 'pending_advisor'
       RETURNING id`,
      [reqRow.rows[0].registration_id, registrationStatus]
    );
    if (registrationRes.rowCount === 0) {
      return { error: "REGISTRATION_STATE_CONFLICT", status: 409 };
    }

    const bindingStatus = action === "approve" ? "approved" : "rejected";
    await client.query(
      `UPDATE advisor_bind_requests
       SET status = $2::advisor_request_status,
            review_note = CASE WHEN $2 = 'rejected' THEN $3 ELSE review_note END,
            reviewed_at = now()
       WHERE id = $1`,
      [bindId, bindingStatus, reason || null]
    );

    await client.query(
      `UPDATE advisor_bind_requests
       SET status = 'rejected',
           review_note = coalesce(review_note, 'Auto-closed after final advisor decision'),
           reviewed_at = coalesce(reviewed_at, now())
       WHERE registration_id = $1
         AND status = 'pending'
         AND id <> $2`,
      [reqRow.rows[0].registration_id, bindId]
    );

    return { ok: true };
  });
}

async function resolveTeamBinding({ bindId, advisorId, action, reason }) {
  return withTx(async (client) => {
    const reqRow = await client.query(
      `SELECT id, team_registration_id, advisor_id
       FROM team_advisor_bind_requests
       WHERE id = $1 AND status = 'pending'
       FOR UPDATE`,
      [bindId]
    );
    if (reqRow.rowCount === 0) {
      return { error: "BINDING_NOT_FOUND", status: 404 };
    }
    if (reqRow.rows[0].advisor_id !== advisorId) {
      return { error: "FORBIDDEN", status: 403 };
    }

    const registrationStatus = action === "approve" ? "confirmed" : "rejected";
    const registrationRes = await client.query(
      `UPDATE team_registrations
       SET status = $2::team_registration_status, updated_at = now()
       WHERE id = $1
         AND status = 'pending_advisor'
       RETURNING id`,
      [reqRow.rows[0].team_registration_id, registrationStatus]
    );
    if (registrationRes.rowCount === 0) {
      return { error: "TEAM_REGISTRATION_STATE_CONFLICT", status: 409 };
    }

    const bindingStatus = action === "approve" ? "approved" : "rejected";
    await client.query(
      `UPDATE team_advisor_bind_requests
       SET status = $2::advisor_request_status,
            review_note = CASE WHEN $2 = 'rejected' THEN $3 ELSE review_note END,
            reviewed_at = now()
       WHERE id = $1`,
      [bindId, bindingStatus, reason || null]
    );

    await client.query(
      `UPDATE team_advisor_bind_requests
       SET status = 'rejected',
           review_note = coalesce(review_note, 'Auto-closed after final advisor decision'),
           reviewed_at = coalesce(reviewed_at, now())
       WHERE team_registration_id = $1
         AND status = 'pending'
         AND id <> $2`,
      [reqRow.rows[0].team_registration_id, bindId]
    );

    return { ok: true };
  });
}

export function registerAdvisorReviewRoutes(app) {
  app.get("/advisor-bindings/pending", { preHandler: app.requireRoles(["staff", "reviewer"]) }, async (request) => {
    const rows = await query(
      `SELECT *
       FROM (
         SELECT abr.id,
                'individual'::text AS binding_type,
                abr.registration_id,
                NULL::uuid AS team_registration_id,
                abr.advisor_id,
                abr.requester_id,
                abr.status::text AS status,
                abr.review_note,
                abr.reviewed_at,
                abr.created_at,
                u.display_name AS requester_name
         FROM advisor_bind_requests abr
         JOIN users u ON u.id = abr.requester_id
         JOIN registrations r ON r.id = abr.registration_id
         WHERE abr.advisor_id = $1
           AND abr.status = 'pending'
           AND r.status = 'pending_advisor'
         UNION ALL
         SELECT tabr.id,
                'team'::text AS binding_type,
                NULL::uuid AS registration_id,
                tabr.team_registration_id,
                tabr.advisor_id,
                tabr.requester_id,
                tabr.status::text AS status,
                tabr.review_note,
                tabr.reviewed_at,
                tabr.created_at,
                u.display_name AS requester_name
         FROM team_advisor_bind_requests tabr
         JOIN users u ON u.id = tabr.requester_id
         JOIN team_registrations tr ON tr.id = tabr.team_registration_id
         WHERE tabr.advisor_id = $1
           AND tabr.status = 'pending'
           AND tr.status = 'pending_advisor'
       ) pending
       ORDER BY created_at DESC`,
      [request.currentUser.id]
    );
    return { items: rows.rows };
  });

  app.post("/advisor-bindings/:id/approve", {
    preHandler: app.requireRoles(["staff", "reviewer"]),
    schema: { params: uuidIdParamSchema }
  }, async (request, reply) => {
    const outcome = await resolveIndividualBinding({
      bindId: request.params.id,
      advisorId: request.currentUser.id,
      action: "approve"
    });
    if (outcome.error) {
      return reply.code(outcome.status).send({ error: outcome.error });
    }
    return reply.send({ ok: true });
  });

  app.post("/advisor-bindings/:id/reject", {
    preHandler: app.requireRoles(["staff", "reviewer"]),
    schema: {
      params: uuidIdParamSchema,
      body: { type: "object", properties: { reason: { type: "string" } } }
    }
  }, async (request, reply) => {
    const outcome = await resolveIndividualBinding({
      bindId: request.params.id,
      advisorId: request.currentUser.id,
      action: "reject",
      reason: request.body?.reason || "No reason provided"
    });
    if (outcome.error) {
      return reply.code(outcome.status).send({ error: outcome.error });
    }
    return reply.send({ ok: true });
  });

  app.post("/team-advisor-bindings/:id/approve", {
    preHandler: app.requireRoles(["staff", "reviewer"]),
    schema: { params: uuidIdParamSchema }
  }, async (request, reply) => {
    const outcome = await resolveTeamBinding({
      bindId: request.params.id,
      advisorId: request.currentUser.id,
      action: "approve"
    });
    if (outcome.error) {
      return reply.code(outcome.status).send({ error: outcome.error });
    }
    return { ok: true };
  });

  app.post("/team-advisor-bindings/:id/reject", {
    preHandler: app.requireRoles(["staff", "reviewer"]),
    schema: {
      params: uuidIdParamSchema,
      body: { type: "object", properties: { reason: { type: "string" } } }
    }
  }, async (request, reply) => {
    const outcome = await resolveTeamBinding({
      bindId: request.params.id,
      advisorId: request.currentUser.id,
      action: "reject",
      reason: request.body?.reason || "No reason provided"
    });
    if (outcome.error) {
      return reply.code(outcome.status).send({ error: outcome.error });
    }
    return { ok: true };
  });
}
