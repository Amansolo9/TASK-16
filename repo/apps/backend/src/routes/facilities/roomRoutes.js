import { query, withTx } from "../../db.js";
import { facilitiesRoomCreateBodySchema, facilitiesRoomUpdateBodySchema } from "../../validation/routeSchemas.js";

function invalidCapacityReply(reply) {
  return reply.code(400).send({
    error: "VALIDATION_FAILED",
    fields: [{ field: "capacity", type: "invalid", message: "capacity must be a positive number" }]
  });
}

export function registerFacilitiesRoomRoutes(app) {
  app.get("/rooms", { preHandler: app.requireAuth }, async (request) => {
    const textQuery = request.query?.query ? `%${String(request.query.query).trim()}%` : null;
    const values = [];
    const where = [];

    if (textQuery) {
      values.push(textQuery);
      where.push(`(building_code ILIKE $${values.length} OR floor_code ILIKE $${values.length} OR room_code ILIKE $${values.length} OR coalesce(equipment, '') ILIKE $${values.length})`);
    }

    const rows = await query(
      `SELECT *
       FROM rooms
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY building_code, floor_code, room_code`,
      values
    );
    return { items: rows.rows };
  });

  app.post("/rooms", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [async (request, reply) => {
      if (!Number.isInteger(request.body?.capacity) || request.body.capacity <= 0) {
        return invalidCapacityReply(reply);
      }
    }],
    schema: {
      body: facilitiesRoomCreateBodySchema
    }
  }, async (request, reply) => {
    const { buildingCode, floorCode, roomCode, capacity, equipment, accessibilityNotes, availabilityTags = [] } = request.body || {};

    const room = await withTx(async (client) => {
      const inserted = await client.query(
        `INSERT INTO rooms(building_code, floor_code, room_code, capacity, equipment, accessibility_notes, availability_tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [buildingCode, floorCode, roomCode, capacity, equipment || null, accessibilityNotes || null, availabilityTags]
      );
      await client.query(
        `INSERT INTO room_change_history(room_id, changed_by, change_payload)
         VALUES ($1, $2, $3::jsonb)`,
        [inserted.rows[0].id, request.currentUser.id, JSON.stringify({ action: "create", room: inserted.rows[0] })]
      );
      return inserted.rows[0];
    });

    return { room };
  });

  app.put("/rooms/:id", {
    preHandler: app.requireRoles(["facilities_admin"]),
    preValidation: [async (request, reply) => {
      if (request.body?.capacity !== undefined) {
        if (!Number.isInteger(request.body.capacity) || request.body.capacity <= 0) {
          return invalidCapacityReply(reply);
        }
      }
    }],
    schema: {
      body: facilitiesRoomUpdateBodySchema
    }
  }, async (request, reply) => {
    const { id } = request.params;
    const { capacity, equipment, accessibilityNotes, availabilityTags } = request.body || {};

    const room = await withTx(async (client) => {
      const before = await client.query("SELECT * FROM rooms WHERE id = $1", [id]);
      if (before.rowCount === 0) return null;

      const updated = await client.query(
        `UPDATE rooms
         SET capacity = coalesce($2, capacity),
             equipment = coalesce($3, equipment),
             accessibility_notes = coalesce($4, accessibility_notes),
             availability_tags = coalesce($5, availability_tags),
             updated_at = now()
         WHERE id = $1
         RETURNING *`,
        [id, capacity !== undefined ? capacity : null, equipment, accessibilityNotes, availabilityTags]
      );

      await client.query(
        `INSERT INTO room_change_history(room_id, changed_by, change_payload)
         VALUES ($1, $2, $3::jsonb)`,
        [id, request.currentUser.id, JSON.stringify({ action: "update", before: before.rows[0], after: updated.rows[0] })]
      );

      return updated.rows[0];
    });

    if (!room) return reply.code(404).send({ error: "ROOM_NOT_FOUND" });
    return { room };
  });

  app.delete("/rooms/:id", { preHandler: app.requireRoles(["facilities_admin"]) }, async (request, reply) => {
    const roomInUse = await query(`SELECT 1 FROM sessions WHERE room_id = $1 LIMIT 1`, [request.params.id]);
    if (roomInUse.rowCount > 0) return reply.code(409).send({ error: "ROOM_IN_USE" });

    const deleted = await query(`DELETE FROM rooms WHERE id = $1 RETURNING id`, [request.params.id]);
    if (deleted.rowCount === 0) return reply.code(404).send({ error: "ROOM_NOT_FOUND" });
    return { ok: true };
  });
}
