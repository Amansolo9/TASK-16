import { config } from "../../config.js";
import { query, withTx } from "../../db.js";
import { evaluateSessionTimeValidity } from "../../utils/securityPolicy.js";
import { uuidStringSchema } from "../../validation/routeSchemas.js";

const TEN_MINUTES_MS = 10 * 60 * 1000;

export function registerSecurityCheckinRoutes(app) {
  app.post("/check-in", {
    preHandler: app.requireRoles(["security_officer"]),
    schema: {
      body: {
        type: "object",
        required: ["userId", "sessionId", "buildingCode"],
        properties: {
          userId: uuidStringSchema,
          sessionId: uuidStringSchema,
          buildingCode: { type: "string", minLength: 1, pattern: "\\S" },
          overrideReason: { type: ["string", "null"] }
        }
      }
    }
  }, async (request, reply) => {
    const { userId, sessionId } = request.body || {};
    const buildingCode = String(request.body?.buildingCode || "").trim();
    const overrideReason = String(request.body?.overrideReason || "").trim();

    const userRes = await query("SELECT id, is_blacklisted FROM users WHERE id = $1", [userId]);
    if (userRes.rowCount === 0) return reply.code(404).send({ error: "USER_NOT_FOUND" });
    if (userRes.rows[0].is_blacklisted) return reply.code(403).send({ error: "USER_BLACKLISTED" });

    const regRes = await query(
      `SELECT status, starts_at, ends_at, building_code
       FROM (
         SELECT r.status::text AS status, s.starts_at, s.ends_at, c.building_code
         FROM registrations r
         JOIN sessions s ON s.id = r.session_id
         JOIN classes c ON c.id = s.class_id
         WHERE r.user_id = $1 AND r.session_id = $2
         UNION ALL
         SELECT tr.status::text AS status, s.starts_at, s.ends_at, c.building_code
         FROM team_registrations tr
         JOIN team_members tm ON tm.team_id = tr.team_id
         JOIN sessions s ON s.id = tr.session_id
         JOIN classes c ON c.id = s.class_id
         WHERE tm.user_id = $1 AND tr.session_id = $2
       ) registrations
       ORDER BY CASE WHEN status = 'confirmed' THEN 0 ELSE 1 END
       LIMIT 1`,
      [userId, sessionId]
    );
    if (regRes.rowCount === 0 || regRes.rows[0].status !== "confirmed") return reply.code(403).send({ error: "REGISTRATION_NOT_VALID" });

    const timeValidity = evaluateSessionTimeValidity({
      now: new Date(),
      startsAt: regRes.rows[0].starts_at,
      endsAt: regRes.rows[0].ends_at,
      earlyCheckinMinutes: config.checkinEarlyWindowMinutes
    });
    if (!timeValidity.valid) return reply.code(409).send({ error: timeValidity.code, message: timeValidity.message });

    const crossLocation = regRes.rows[0].building_code !== buildingCode;
    let result;
    try {
      result = await withTx(async (client) => {
        await client.query(
          "SELECT pg_advisory_xact_lock(('x' || substr(md5($1), 1, 16))::bit(64)::bigint)",
          [userId]
        );

        const lastCheckIn = await client.query(
          `SELECT id, checkin_at
           FROM checkin_ledger
           WHERE user_id = $1 AND checkin_at IS NOT NULL
           ORDER BY checkin_at DESC
           LIMIT 1`,
          [userId]
        );
        if (lastCheckIn.rowCount > 0) {
          const diff = Date.now() - new Date(lastCheckIn.rows[0].checkin_at).getTime();
          if (diff < TEN_MINUTES_MS && !overrideReason) {
            await client.query(
              `INSERT INTO entry_exceptions(user_id, session_id, exception_type, details)
               VALUES ($1, $2, 'anti_passback_violation', jsonb_build_object('minutes_window', 10))`,
              [userId, sessionId]
            );
            const error = new Error("ANTI_PASSBACK_BLOCKED");
            error.statusCode = 409;
            error.reasonCode = "CHECKIN_WITHIN_10_MINUTES";
            throw error;
          }
          if (diff < TEN_MINUTES_MS && overrideReason.length < 8) {
            const error = new Error("OVERRIDE_REASON_TOO_SHORT");
            error.statusCode = 400;
            throw error;
          }
        }

      const inserted = await client.query(
        `INSERT INTO checkin_ledger(user_id, session_id, building_code, checkin_at, override_reason, override_officer_id, override_timestamp, override_type)
          VALUES ($1, $2, $3, now(), $4, $5, CASE WHEN $4::text IS NULL THEN NULL ELSE now() END,
                  CASE WHEN $4::text IS NULL THEN NULL ELSE 'anti_passback_bypass' END)
          RETURNING *`,
        [userId, sessionId, buildingCode, overrideReason || null, request.currentUser.id]
      );

      if (crossLocation) {
        await client.query(
          `INSERT INTO entry_exceptions(user_id, session_id, ledger_id, exception_type, details)
           VALUES ($1, $2, $3, 'cross_location_attempt', jsonb_build_object('assigned_building', $4::text, 'actual_building', $5::text))`,
          [userId, sessionId, inserted.rows[0].id, regRes.rows[0].building_code, buildingCode]
        );
      }

      return inserted.rows[0];
      });
    } catch (error) {
      if (error.message === "ANTI_PASSBACK_BLOCKED") {
        return reply.code(409).send({ error: "ANTI_PASSBACK_BLOCKED", reasonCode: error.reasonCode || "CHECKIN_WITHIN_10_MINUTES" });
      }
      if (error.message === "OVERRIDE_REASON_TOO_SHORT") {
        return reply.code(400).send({ error: "OVERRIDE_REASON_TOO_SHORT" });
      }
      throw error;
    }

    return reply.send({ ledger: result, crossLocation });
  });

  app.post("/check-out", {
    preHandler: app.requireRoles(["security_officer"]),
    schema: {
      body: {
        type: "object",
        required: ["ledgerId"],
        properties: { ledgerId: uuidStringSchema }
      }
    }
  }, async (request, reply) => {
    const { ledgerId } = request.body || {};
    const ledger = await query("SELECT id FROM checkin_ledger WHERE id = $1", [ledgerId]);
    if (ledger.rowCount === 0) return reply.code(404).send({ error: "LEDGER_NOT_FOUND" });

    const updated = await withTx(async (client) => {
      const updateRes = await client.query(
        "UPDATE checkin_ledger SET checkout_at = now(), updated_at = now() WHERE id = $1 AND checkout_at IS NULL RETURNING *",
        [ledgerId]
      );
      if (updateRes.rowCount === 0) {
        return null;
      }

      await client.query(
        `INSERT INTO entry_exceptions(user_id, session_id, ledger_id, exception_type, details)
         SELECT l.user_id, l.session_id, l.id, 'overtime_stay', jsonb_build_object('overtime_minutes', EXTRACT(EPOCH FROM (now() - s.ends_at)) / 60)
         FROM checkin_ledger l
         JOIN sessions s ON s.id = l.session_id
         WHERE l.id = $1
           AND now() > s.ends_at + interval '30 minutes'
           AND NOT EXISTS (
             SELECT 1
             FROM entry_exceptions ex
             WHERE ex.ledger_id = l.id
               AND ex.exception_type = 'overtime_stay'
           )`,
        [ledgerId]
      );

      return updateRes.rows[0];
    });

    if (!updated) {
      return reply.code(409).send({ error: "LEDGER_ALREADY_CHECKED_OUT" });
    }

    return reply.send({ ledger: updated });
  });
}
