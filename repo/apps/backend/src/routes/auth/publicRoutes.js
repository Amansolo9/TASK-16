import argon2 from "argon2";
import { createSession, revokeAllSessionsForUser, setSessionCookie, verifyPasswordAndUpgrade } from "../../auth.js";
import { config } from "../../config.js";
import { query } from "../../db.js";
import { createBodyFieldTrimmer, ensureMatchingPasswords } from "../../validation/requestValidation.js";
import { authLoginBodySchema, authSignupBodySchema } from "../../validation/routeSchemas.js";

export function registerAuthPublicRoutes(app) {
  const bootstrapFailWindowSeconds = 15 * 60;
  const bootstrapFailLimit = 8;

  app.post("/bootstrap/first-facilities-admin", {
    preValidation: [
      createBodyFieldTrimmer(["username", "displayName", "mobile"]),
      ensureMatchingPasswords
    ],
    schema: {
      body: authSignupBodySchema,
      headers: {
        type: "object",
        required: ["x-bootstrap-token"],
        properties: {
          "x-bootstrap-token": { type: "string", minLength: 1 }
        }
      }
    }
  }, async (request, reply) => {
    if (!config.bootstrapAdminToken) {
      return reply.code(503).send({ error: "BOOTSTRAP_DISABLED" });
    }

    const providedToken = String(request.headers["x-bootstrap-token"] || "").trim();
    if (!providedToken || providedToken !== config.bootstrapAdminToken) {
      const rateKey = `bootstrap-fail:${request.ip || "unknown"}`;
      const attempts = await app.redis.incr(rateKey);
      if (attempts === 1) {
        await app.redis.expire(rateKey, bootstrapFailWindowSeconds);
      }
      request.log.warn({ ip: request.ip, attempts }, "bootstrap token validation failed");
      if (attempts > bootstrapFailLimit) {
        return reply.code(429).send({ error: "BOOTSTRAP_RATE_LIMITED" });
      }
      return reply.code(403).send({ error: "BOOTSTRAP_TOKEN_INVALID" });
    }

    const adminExists = await query(
      `SELECT 1
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE r.role_key = 'facilities_admin'
       LIMIT 1`
    );
    if (adminExists.rowCount > 0) {
      return reply.code(409).send({ error: "BOOTSTRAP_ALREADY_COMPLETED" });
    }

    const { username, displayName, mobile, password } = request.body;
    const existing = await query("SELECT id FROM users WHERE username = $1", [username]);
    if (existing.rowCount > 0) return reply.code(409).send({ error: "USERNAME_ALREADY_EXISTS" });

    const role = await query("SELECT id FROM roles WHERE role_key = 'facilities_admin' LIMIT 1");
    if (role.rowCount === 0) {
      return reply.code(500).send({ error: "BOOTSTRAP_ROLE_MISSING" });
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: config.hashPolicy.memoryCost,
      timeCost: config.hashPolicy.timeCost,
      parallelism: config.hashPolicy.parallelism
    });

    const created = await query(
      `INSERT INTO users(username, password_hash, password_algo, password_params_version, display_name, mobile_encrypted, account_status, password_set_at)
       VALUES ($1, $2, 'argon2id', $3, $4, pgp_sym_encrypt($5, $6), 'active', now())
       RETURNING id`,
      [username, passwordHash, config.hashPolicy.version, displayName, mobile, config.encryptionKey]
    );

    await query(
      `INSERT INTO user_roles(user_id, role_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [created.rows[0].id, role.rows[0].id]
    );

    return reply.code(201).send({ ok: true, userId: created.rows[0].id, role: "facilities_admin" });
  });

  app.post("/signup", {
    preValidation: [
      createBodyFieldTrimmer(["username", "displayName", "mobile"]),
      ensureMatchingPasswords
    ],
    schema: {
      body: authSignupBodySchema
    }
  }, async (request, reply) => {
    const { username, displayName, mobile, password } = request.body;

    const existing = await query("SELECT id FROM users WHERE username = $1", [username]);
    if (existing.rowCount > 0) return reply.code(409).send({ error: "USERNAME_ALREADY_EXISTS" });

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: config.hashPolicy.memoryCost,
      timeCost: config.hashPolicy.timeCost,
      parallelism: config.hashPolicy.parallelism
    });

    await query(
      `INSERT INTO users(username, password_hash, password_algo, password_params_version, display_name, mobile_encrypted, account_status, password_set_at)
       VALUES ($1, $2, 'argon2id', $3, $4, pgp_sym_encrypt($5, $6), 'pending', now())`,
      [username, passwordHash, config.hashPolicy.version, displayName, mobile, config.encryptionKey]
    );

    return reply.code(202).send({ ok: true, status: "pending_approval" });
  });

  app.post("/login", {
    preValidation: [createBodyFieldTrimmer(["username"])],
    schema: {
      body: authLoginBodySchema
    }
  }, async (request, reply) => {
    const { username, password } = request.body;
    const result = await query(
      `SELECT id, username, password_hash, password_params_version, is_locked, lock_until,
              is_blacklisted, failed_attempts, account_status
       FROM users
       WHERE username = $1`,
      [username]
    );
    if (result.rowCount === 0) return reply.code(401).send({ error: "INVALID_CREDENTIALS" });

    const user = result.rows[0];
    const now = new Date();
    const lockActive = user.lock_until && new Date(user.lock_until) > now;
    if (user.account_status === "pending") return reply.code(403).send({ error: "ACCOUNT_PENDING_APPROVAL" });
    if (user.account_status === "rejected") return reply.code(403).send({ error: "ACCOUNT_REJECTED" });
    if (user.account_status === "disabled") return reply.code(403).send({ error: "ACCOUNT_DISABLED" });
    if (user.is_blacklisted || lockActive) return reply.code(423).send({ error: "ACCOUNT_LOCKED_OR_BLOCKED" });

    if (user.is_locked && !lockActive) {
      await query("UPDATE users SET is_locked = false, lock_until = NULL, updated_at = now() WHERE id = $1", [user.id]);
    }

    const verified = await verifyPasswordAndUpgrade(user, password);
    if (!verified) {
      const nextAttempts = Number(user.failed_attempts) + 1;
      if (nextAttempts >= 5) {
        await query(
          `UPDATE users
           SET failed_attempts = 0, lock_until = now() + interval '15 minutes', is_locked = true, updated_at = now()
           WHERE id = $1`,
          [user.id]
        );
        await revokeAllSessionsForUser(user.id);
        return reply.code(423).send({ error: "ACCOUNT_LOCKED_15_MIN" });
      }

      await query("UPDATE users SET failed_attempts = $2, updated_at = now() WHERE id = $1", [user.id, nextAttempts]);
      return reply.code(401).send({ error: "INVALID_CREDENTIALS" });
    }

    await query("UPDATE users SET failed_attempts = 0, is_locked = false, lock_until = NULL, updated_at = now() WHERE id = $1", [user.id]);
    const sid = await createSession(user.id);
    setSessionCookie(reply, sid);
    return reply.send({ ok: true });
  });
}
