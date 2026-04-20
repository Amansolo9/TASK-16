import { clearSessionCookie, revokeAllSessionsForUser, revokeSession } from "../../auth.js";
import { config } from "../../config.js";
import { query } from "../../db.js";

export function registerAuthSessionRoutes(app) {
  app.post("/logout", { preHandler: app.requireAuth }, async (request, reply) => {
    await revokeSession(request.currentSession.id);
    clearSessionCookie(reply);
    return reply.send({ ok: true });
  });

  app.post("/logout-all", { preHandler: app.requireAuth }, async (request, reply) => {
    await revokeAllSessionsForUser(request.currentUser.id);
    clearSessionCookie(reply);
    return reply.send({ ok: true });
  });

  app.get("/me", { preHandler: app.requireAuth }, async (request) => {
    const profile = await query(
      `SELECT id, username, display_name,
              pgp_sym_decrypt(mobile_encrypted, $2) AS mobile,
              created_at
       FROM users
       WHERE id = $1`,
      [request.currentUser.id, config.encryptionKey]
    );
    const row = profile.rows[0];
    const mobile = row.mobile ? `${row.mobile.slice(0, 3)}****${row.mobile.slice(-3)}` : null;

    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      mobileMasked: mobile,
      roles: request.currentUser.roles
    };
  });

  app.get("/sessions", { preHandler: app.requireAuth }, async (request) => {
    const sessions = await query(
      `SELECT id, created_at, last_seen_at, idle_expires_at, absolute_expires_at
       FROM user_sessions
       WHERE user_id = $1 AND revoked_at IS NULL
       ORDER BY created_at DESC`,
      [request.currentUser.id]
    );
    return { sessions: sessions.rows };
  });

  app.get("/users/:id/sessions", { preHandler: app.requireRoles(["facilities_admin"]) }, async (request) => {
    const sessions = await query(
      `SELECT id, user_id, created_at, last_seen_at, idle_expires_at, absolute_expires_at, revoked_at
       FROM user_sessions
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [request.params.id]
    );
    return { sessions: sessions.rows };
  });

  app.delete("/sessions/:id", { preHandler: app.requireAuth }, async (request, reply) => {
    const targetId = request.params.id;
    const found = await query("SELECT user_id FROM user_sessions WHERE id = $1", [targetId]);
    if (found.rowCount === 0) return reply.code(404).send({ error: "SESSION_NOT_FOUND" });

    const isOwner = found.rows[0].user_id === request.currentUser.id;
    const isAdmin = request.currentUser.roles.includes("facilities_admin");
    if (!isOwner && !isAdmin) return reply.code(403).send({ error: "FORBIDDEN" });

    await query("UPDATE user_sessions SET revoked_at = now() WHERE id = $1", [targetId]);
    return reply.send({ ok: true });
  });
}
