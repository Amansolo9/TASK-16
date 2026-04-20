import { config } from "../../config.js";
import { query } from "../../db.js";
import { uuidStringSchema } from "../../validation/routeSchemas.js";

export function registerSecurityLookupRoutes(app) {
  app.post("/lookup-identifier", {
    preHandler: app.requireRoles(["security_officer"]),
    schema: {
      body: {
        type: "object",
        properties: {
          badgeCode: { type: ["string", "null"] },
          mobile: { type: ["string", "null"] }
        },
        additionalProperties: false
      }
    }
  }, async (request, reply) => {
    const badgeCode = String(request.body?.badgeCode || "").trim();
    const mobile = String(request.body?.mobile || "").trim();
    if ((!badgeCode && !mobile) || (badgeCode && mobile)) {
      return reply.code(400).send({ error: "IDENTIFIER_REQUIRED" });
    }

    const badgeLookupSql = `SELECT id, username, display_name, badge_code,
                                   substring(pgp_sym_decrypt(mobile_encrypted, $2) from 1 for 3) || '****' || right(pgp_sym_decrypt(mobile_encrypted, $2), 3) AS mobile_masked
                            FROM users
                            WHERE badge_code = $1
                            LIMIT 1`;
    const mobileLookupSql = `SELECT id, username, display_name, badge_code,
                                    substring(pgp_sym_decrypt(mobile_encrypted, $2) from 1 for 3) || '****' || right(pgp_sym_decrypt(mobile_encrypted, $2), 3) AS mobile_masked
                             FROM users
                             WHERE pgp_sym_decrypt(mobile_encrypted, $2) = $1
                             ORDER BY created_at ASC
                             LIMIT 10`;

    const result = await query(badgeCode ? badgeLookupSql : mobileLookupSql, [badgeCode || mobile, config.encryptionKey]);
    if (result.rowCount === 0) return reply.code(404).send({ error: "IDENTIFIER_NOT_FOUND" });
    if (!badgeCode && result.rowCount > 1) {
      return reply.code(409).send({
        error: "IDENTIFIER_AMBIGUOUS",
        resolution: "USE_BADGE_CODE_OR_SELECT_CANDIDATE",
        candidates: result.rows.map((row) => ({
          id: row.id,
          username: row.username,
          display_name: row.display_name,
          badge_code: row.badge_code,
          mobile_masked: row.mobile_masked
        }))
      });
    }
    return { user: result.rows[0] };
  });

  app.post("/lookup-identifier/resolve", {
    preHandler: app.requireRoles(["security_officer"]),
    schema: {
      body: {
        type: "object",
        required: ["mobile", "userId"],
        properties: {
          mobile: { type: "string", minLength: 1, pattern: "\\S" },
          userId: uuidStringSchema
        },
        additionalProperties: false
      }
    }
  }, async (request, reply) => {
    const mobile = String(request.body.mobile || "").trim();
    const result = await query(
      `SELECT id, username, display_name, badge_code,
              substring(pgp_sym_decrypt(mobile_encrypted, $3) from 1 for 3) || '****' || right(pgp_sym_decrypt(mobile_encrypted, $3), 3) AS mobile_masked
       FROM users
       WHERE id = $1
         AND pgp_sym_decrypt(mobile_encrypted, $3) = $2
       LIMIT 1`,
      [request.body.userId, mobile, config.encryptionKey]
    );
    if (result.rowCount === 0) {
      return reply.code(404).send({ error: "IDENTIFIER_RESOLUTION_NOT_FOUND" });
    }
    return { user: result.rows[0] };
  });

  app.get("/eligible-sessions/:userId", {
    preHandler: app.requireRoles(["security_officer"]),
    schema: {
      params: {
        type: "object",
        required: ["userId"],
        properties: {
          userId: uuidStringSchema
        }
      }
    }
  }, async (request) => {
    const rows = await query(
      `WITH combined AS (
         SELECT r.id AS registration_id,
                'individual'::text AS registration_type,
                r.status::text AS status,
                s.id AS session_id,
                s.starts_at,
                s.ends_at,
                c.title,
                c.code,
                c.building_code,
                room.room_code
         FROM registrations r
         JOIN sessions s ON s.id = r.session_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN rooms room ON room.id = s.room_id
         WHERE r.user_id = $1
           AND r.status = 'confirmed'

         UNION ALL

         SELECT tr.id AS registration_id,
                'team'::text AS registration_type,
                tr.status::text AS status,
                s.id AS session_id,
                s.starts_at,
                s.ends_at,
                c.title,
                c.code,
                c.building_code,
                room.room_code
         FROM team_registrations tr
         JOIN team_members tm ON tm.team_id = tr.team_id
         JOIN sessions s ON s.id = tr.session_id
         JOIN classes c ON c.id = s.class_id
         LEFT JOIN rooms room ON room.id = s.room_id
         WHERE tm.user_id = $1
           AND tr.status = 'confirmed'
       ), deduped AS (
         SELECT DISTINCT ON (session_id)
                registration_id,
                registration_type,
                status,
                session_id,
                starts_at,
                ends_at,
                title,
                code,
                building_code,
                room_code
         FROM combined
         ORDER BY session_id, starts_at DESC
       )
       SELECT *
       FROM deduped
       ORDER BY starts_at DESC`,
      [request.params.userId]
    );
    return { items: rows.rows };
  });

  app.get("/active-ledger", { preHandler: app.requireRoles(["security_officer"]) }, async () => {
    const rows = await query(
      `SELECT l.id, l.user_id, u.display_name, l.session_id, c.title AS class_title, l.building_code, l.checkin_at
       FROM checkin_ledger l
       JOIN users u ON u.id = l.user_id
       JOIN sessions s ON s.id = l.session_id
       JOIN classes c ON c.id = s.class_id
       WHERE l.checkout_at IS NULL
       ORDER BY l.checkin_at DESC`
    );
    return { items: rows.rows };
  });
}
