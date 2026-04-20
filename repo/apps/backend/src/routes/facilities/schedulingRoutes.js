import { query } from "../../db.js";
import { createChronologicalFieldsGuard, isChronological } from "../../validation/requestValidation.js";
import {
  facilitiesClassCreateBodySchema,
  facilitiesClassUpdateBodySchema,
  facilitiesSessionCreateBodySchema,
  facilitiesSessionUpdateBodySchema,
  uuidIdParamSchema
} from "../../validation/routeSchemas.js";

export function registerFacilitiesSchedulingRoutes(app) {
  app.post("/classes", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [createChronologicalFieldsGuard("registrationOpenAt", "registrationCloseAt", "INVALID_REGISTRATION_WINDOW")],
    schema: {
      body: facilitiesClassCreateBodySchema
    }
  }, async (request, reply) => {
    const { code, title, description, buildingCode, registrationOpenAt, registrationCloseAt } = request.body || {};

    try {
      const created = await query(
        `INSERT INTO classes(code, title, description, building_code, registration_open_at, registration_close_at)
         VALUES ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
         RETURNING *`,
        [code, title, description || "", buildingCode, registrationOpenAt, registrationCloseAt]
      );
      return reply.code(201).send({ classItem: created.rows[0] });
    } catch (error) {
      if (error.code === "23505") {
        return reply.code(409).send({ error: "CLASS_CODE_CONFLICT" });
      }
      throw error;
    }
  });

  app.put("/classes/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [createChronologicalFieldsGuard("registrationOpenAt", "registrationCloseAt", "INVALID_REGISTRATION_WINDOW")],
    schema: {
      params: uuidIdParamSchema,
      body: facilitiesClassUpdateBodySchema
    }
  }, async (request, reply) => {
    const { code, title, description, buildingCode, registrationOpenAt, registrationCloseAt } = request.body || {};

    try {
      const updated = await query(
        `UPDATE classes
         SET code = coalesce($2, code),
             title = coalesce($3, title),
             description = coalesce($4, description),
             building_code = coalesce($5, building_code),
             registration_open_at = coalesce($6::timestamptz, registration_open_at),
             registration_close_at = coalesce($7::timestamptz, registration_close_at),
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [
          request.params.id,
          code,
          title,
          description,
          buildingCode,
          registrationOpenAt ?? null,
          registrationCloseAt ?? null
        ]
      );

      if (updated.rowCount === 0) {
        return reply.code(404).send({ error: "CLASS_NOT_FOUND" });
      }

      return { classItem: updated.rows[0] };
    } catch (error) {
      if (error.code === "23505") {
        return reply.code(409).send({ error: "CLASS_CODE_CONFLICT" });
      }
      throw error;
    }
  });

  app.delete("/classes/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const inUse = await query(
      `SELECT 1
       FROM sessions s
       WHERE s.class_id = $1
         AND (
           EXISTS (SELECT 1 FROM registrations r WHERE r.session_id = s.id AND r.status IN ('pending_advisor', 'confirmed'))
           OR EXISTS (SELECT 1 FROM team_registrations tr WHERE tr.session_id = s.id AND tr.status IN ('pending_advisor', 'confirmed'))
         )
       LIMIT 1`,
      [request.params.id]
    );
    if (inUse.rowCount > 0) {
      return reply.code(409).send({ error: "CLASS_HAS_ACTIVE_REGISTRATIONS" });
    }

    const deleted = await query(
      `DELETE FROM classes
       WHERE id = $1
       RETURNING id`,
      [request.params.id]
    );

    if (deleted.rowCount === 0) {
      return reply.code(404).send({ error: "CLASS_NOT_FOUND" });
    }

    return { ok: true };
  });

  app.post("/sessions", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      body: facilitiesSessionCreateBodySchema
    }
  }, async (request, reply) => {
    const { classId, roomId, startsAt, endsAt, seatQuota } = request.body || {};

    if (!isChronological(startsAt, endsAt)) {
      return reply.code(400).send({ error: "INVALID_SESSION_WINDOW" });
    }

    const classRow = await query("SELECT 1 FROM classes WHERE id = $1", [classId]);
    if (classRow.rowCount === 0) {
      return reply.code(404).send({ error: "CLASS_NOT_FOUND" });
    }

    if (roomId) {
      const room = await query("SELECT 1 FROM rooms WHERE id = $1", [roomId]);
      if (room.rowCount === 0) {
        return reply.code(404).send({ error: "ROOM_NOT_FOUND" });
      }
    }

    const created = await query(
      `INSERT INTO sessions(class_id, room_id, starts_at, ends_at, seat_quota)
       VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5)
       RETURNING *`,
      [classId, roomId || null, startsAt, endsAt, seatQuota]
    );
    return reply.code(201).send({ session: created.rows[0] });
  });

  app.put("/sessions/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema,
      body: facilitiesSessionUpdateBodySchema
    }
  }, async (request, reply) => {
    const { roomId, startsAt, endsAt, seatQuota } = request.body || {};

    const base = await query("SELECT starts_at, ends_at FROM sessions WHERE id = $1", [request.params.id]);
    if (base.rowCount === 0) {
      return reply.code(404).send({ error: "SESSION_NOT_FOUND" });
    }

    const nextStart = startsAt || base.rows[0].starts_at;
    const nextEnd = endsAt || base.rows[0].ends_at;
    if (!isChronological(nextStart, nextEnd)) {
      return reply.code(400).send({ error: "INVALID_SESSION_WINDOW" });
    }

    if (roomId) {
      const room = await query("SELECT 1 FROM rooms WHERE id = $1", [roomId]);
      if (room.rowCount === 0) {
        return reply.code(404).send({ error: "ROOM_NOT_FOUND" });
      }
    }

    const updated = await query(
      `UPDATE sessions
       SET room_id = coalesce($2::uuid, room_id),
           starts_at = coalesce($3::timestamptz, starts_at),
           ends_at = coalesce($4::timestamptz, ends_at),
           seat_quota = coalesce($5::int, seat_quota),
           updated_at = now()
       WHERE id = $1
       RETURNING *`,
      [
        request.params.id,
        roomId || null,
        startsAt ?? null,
        endsAt ?? null,
        seatQuota ?? null
      ]
    );

    return { session: updated.rows[0] };
  });

  app.delete("/sessions/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema
    }
  }, async (request, reply) => {
    const inUse = await query(
      `SELECT 1
       FROM registrations
       WHERE session_id = $1
         AND status IN ('pending_advisor', 'confirmed')
       UNION ALL
       SELECT 1
       FROM team_registrations
       WHERE session_id = $1
         AND status IN ('pending_advisor', 'confirmed')
       LIMIT 1`,
      [request.params.id]
    );
    if (inUse.rowCount > 0) {
      return reply.code(409).send({ error: "SESSION_HAS_ACTIVE_REGISTRATIONS" });
    }

    const deleted = await query(
      `DELETE FROM sessions
       WHERE id = $1
       RETURNING id`,
      [request.params.id]
    );
    if (deleted.rowCount === 0) {
      return reply.code(404).send({ error: "SESSION_NOT_FOUND" });
    }

    return { ok: true };
  });
}
