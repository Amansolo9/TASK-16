import { query } from "../../db.js";

export function registerSecurityAuditRoutes(app) {
  app.get("/exceptions", {
    preHandler: app.requireRoles(["security_officer", "facilities_admin", "reviewer"]),
    schema: {
      querystring: {
        type: "object",
        properties: {
          userId: { type: "string" },
          buildingCode: { type: "string" },
          exceptionType: { type: "string" },
          from: { type: "string", format: "date-time" },
          to: { type: "string", format: "date-time" },
          limit: { type: "integer", minimum: 1, maximum: 500 },
          offset: { type: "integer", minimum: 0 }
        }
      }
    }
  }, async (request) => {
    const { userId, buildingCode, exceptionType, from, to, limit = 100, offset = 0 } = request.query;
    const clauses = [];
    const values = [];

    if (userId) {
      values.push(userId);
      clauses.push(`e.user_id = $${values.length}`);
    }
    if (buildingCode) {
      values.push(buildingCode);
      clauses.push(`l.building_code = $${values.length}`);
    }
    if (exceptionType) {
      values.push(exceptionType);
      clauses.push(`e.exception_type = $${values.length}`);
    }
    if (from) {
      values.push(from);
      clauses.push(`e.created_at >= $${values.length}`);
    }
    if (to) {
      values.push(to);
      clauses.push(`e.created_at <= $${values.length}`);
    }

    values.push(limit, offset);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await query(
      `SELECT e.*, l.building_code, l.override_reason, l.override_officer_id, l.override_timestamp
       FROM entry_exceptions e
       LEFT JOIN checkin_ledger l ON l.id = e.ledger_id
       ${where}
       ORDER BY e.created_at DESC
       LIMIT $${values.length - 1}
       OFFSET $${values.length}`,
      values
    );
    return { items: rows.rows };
  });

  app.get("/overrides", {
    preHandler: app.requireRoles(["security_officer", "facilities_admin", "reviewer"]),
    schema: {
      querystring: {
        type: "object",
        properties: {
          userId: { type: "string" },
          from: { type: "string", format: "date-time" },
          to: { type: "string", format: "date-time" },
          limit: { type: "integer", minimum: 1, maximum: 500 },
          offset: { type: "integer", minimum: 0 }
        }
      }
    }
  }, async (request) => {
    const { userId, from, to, limit = 100, offset = 0 } = request.query;
    const clauses = ["override_reason IS NOT NULL"];
    const values = [];

    if (userId) {
      values.push(userId);
      clauses.push(`user_id = $${values.length}`);
    }
    if (from) {
      values.push(from);
      clauses.push(`checkin_at >= $${values.length}`);
    }
    if (to) {
      values.push(to);
      clauses.push(`checkin_at <= $${values.length}`);
    }

    values.push(limit, offset);
    const rows = await query(
      `SELECT id, user_id, session_id, building_code, checkin_at,
              override_reason, override_officer_id, override_timestamp, override_type
       FROM checkin_ledger
       WHERE ${clauses.join(" AND ")}
       ORDER BY checkin_at DESC
       LIMIT $${values.length - 1}
       OFFSET $${values.length}`,
      values
    );
    return { items: rows.rows };
  });

  app.post("/ledger/:id/annotate", {
    preHandler: app.requireRoles(["security_officer", "facilities_admin", "reviewer"]),
    schema: {
      body: {
        type: "object",
        required: ["note"],
        properties: {
          note: { type: "string", minLength: 3, pattern: "\\S" },
          tags: { type: "array", items: { type: "string" } }
        }
      }
    }
  }, async (request, reply) => {
    const { note, tags = [] } = request.body || {};
    const ledger = await query("SELECT id, user_id, session_id FROM checkin_ledger WHERE id = $1", [request.params.id]);
    if (ledger.rowCount === 0) return reply.code(404).send({ error: "LEDGER_NOT_FOUND" });

    const inserted = await query(
      `INSERT INTO entry_exceptions(user_id, session_id, ledger_id, exception_type, details)
       VALUES ($1, $2, $3, 'ledger_annotation', $4::jsonb)
       RETURNING *`,
      [
        ledger.rows[0].user_id,
        ledger.rows[0].session_id,
        ledger.rows[0].id,
        JSON.stringify({ note: String(note).trim(), tags, annotatedBy: request.currentUser.id })
      ]
    );

    return { annotation: inserted.rows[0] };
  });
}
