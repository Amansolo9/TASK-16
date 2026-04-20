import { config } from "../../config.js";
import { query } from "../../db.js";
import { uuidIdParamSchema } from "../../validation/routeSchemas.js";

export function registerAuthAdminRoutes(app) {
  app.get("/admin/pending-users", { preHandler: app.requireRoles(["facilities_admin"]) }, async () => {
    const rows = await query(
      `SELECT id, username, display_name,
              substring(pgp_sym_decrypt(mobile_encrypted, $1) from 1 for 3) || '****' || right(pgp_sym_decrypt(mobile_encrypted, $1), 3) AS mobile_masked,
              created_at, account_status
       FROM users
       WHERE account_status = 'pending'
       ORDER BY created_at ASC`,
      [config.encryptionKey]
    );
    return { items: rows.rows };
  });

  app.post("/admin/pending-users/:id/approve", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema,
      body: {
        type: "object",
        required: ["roles"],
        properties: {
          roles: { type: "array", minItems: 1, items: { type: "string", minLength: 1 } }
        }
      }
    }
  }, async (request, reply) => {
    const userId = request.params.id;
    const roleKeys = request.body.roles;

    const target = await query("SELECT id, account_status FROM users WHERE id = $1", [userId]);
    if (target.rowCount === 0) return reply.code(404).send({ error: "USER_NOT_FOUND" });
    if (target.rows[0].account_status !== "pending") return reply.code(409).send({ error: "ACCOUNT_NOT_PENDING" });

    const roleRows = await query("SELECT id, role_key FROM roles WHERE role_key = ANY($1::text[])", [roleKeys]);
    if (roleRows.rowCount !== roleKeys.length) return reply.code(400).send({ error: "INVALID_ROLE_SET" });

    await query(
      `UPDATE users
       SET account_status = 'active', approved_by = $2, approved_at = now(), rejection_reason = NULL, updated_at = now()
       WHERE id = $1`,
      [userId, request.currentUser.id]
    );

    for (const role of roleRows.rows) {
      await query(
        `INSERT INTO user_roles(user_id, role_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [userId, role.id]
      );
    }

    return { ok: true };
  });

  app.post("/admin/pending-users/:id/reject", {
    preHandler: app.requireRoles(["facilities_admin"]),
    schema: {
      params: uuidIdParamSchema,
      body: {
        type: "object",
        required: ["reason"],
        properties: {
          reason: { type: "string", minLength: 1, pattern: "\\S" }
        }
      }
    }
  }, async (request, reply) => {
    const userId = request.params.id;
    const reason = String(request.body.reason).trim();

    const target = await query("SELECT id, account_status FROM users WHERE id = $1", [userId]);
    if (target.rowCount === 0) return reply.code(404).send({ error: "USER_NOT_FOUND" });
    if (target.rows[0].account_status !== "pending") return reply.code(409).send({ error: "ACCOUNT_NOT_PENDING" });

    await query(
      `UPDATE users
       SET account_status = 'rejected', approved_by = NULL, approved_at = NULL, rejection_reason = $2, updated_at = now()
       WHERE id = $1`,
      [userId, reason]
    );
    return { ok: true };
  });
}
