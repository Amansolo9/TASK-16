import Fastify from "fastify";
import fs from "node:fs/promises";
import path from "node:path";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Redis from "ioredis";
import { config } from "./config.js";
import { query } from "./db.js";
import { authRoutes } from "./routes/auth.js";
import { registrationRoutes } from "./routes/registration.js";
import { securityRoutes } from "./routes/security.js";
import { communityRoutes } from "./routes/community.js";
import { facilitiesRoutes } from "./routes/facilities.js";
import { searchRoutes } from "./routes/search.js";
import { assetRoutes } from "./routes/assets.js";
import { isOriginAllowed, normalizeOrigin, validateOriginPolicy } from "./utils/webPolicy.js";
import { hasAnyRole } from "./utils/rbac.js";

export function buildServer() {
  const app = Fastify({
    logger: true,
    bodyLimit: config.requestBodyLimitBytes
  });
  const redis = new Redis(config.redisUrl);

  app.decorate("redis", redis);

  app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, true);
        return;
      }
      const normalized = normalizeOrigin(origin);
      cb(null, isOriginAllowed(normalized, config.corsAllowedOrigins));
    },
    credentials: true
  });

  app.register(cookie);

  app.register(fastifyStatic, {
    root: config.assetStorageRoot,
    serve: false,
    maxAge: config.assetCacheSeconds,
    decorateReply: true
  });

  const assetPrefix = config.assetPublicPrefix.replace(/\/+$/, "");
  app.get(`${assetPrefix}/*`, async (request, reply) => {
    const wildcardPath = String(request.params["*"] || "");
    const relativePath = path.posix.normalize(wildcardPath).replace(/^\/+/, "");

    if (!relativePath || relativePath.startsWith("..")) {
      return reply.code(404).send({ error: "ASSET_NOT_FOUND" });
    }

    const assetLookup = await query(
      `SELECT id
       FROM (
         SELECT a.id
         FROM assets a
         WHERE a.storage_path = $1
           AND a.publish_status = 'published'

         UNION ALL

         SELECT a.id
         FROM asset_derivatives d
         JOIN assets a ON a.id = d.asset_id
         WHERE d.storage_path = $1
           AND a.publish_status = 'published'
       ) visible
       LIMIT 1`,
      [relativePath]
    );

    if (assetLookup.rowCount === 0) {
      return reply.code(404).send({ error: "ASSET_NOT_FOUND" });
    }

    reply.header("Cache-Control", `public, max-age=${config.assetCacheSeconds}`);
    return reply.sendFile(relativePath);
  });

  app.decorateRequest("currentUser", null);
  app.decorateRequest("currentSession", null);

  app.addHook("onRequest", async (request, reply) => {
    const error = validateOriginPolicy({
      method: request.method,
      url: request.url,
      headers: request.headers,
      allowedOrigins: config.corsAllowedOrigins,
      assetPublicPrefix: config.assetPublicPrefix,
      csrfEnabled: config.csrfRequireOriginCheck
    });
    if (error) {
      return reply.code(403).send({ error });
    }
  });

  app.decorate("requireAuth", async (request, reply) => {
    const sid = request.cookies[config.sessionCookieName];
    if (!sid) {
      return reply.code(401).send({ error: "UNAUTHENTICATED" });
    }

    let result;
    try {
      result = await query(
        `SELECT s.id AS session_id,
                s.user_id,
                s.revoked_at,
                s.idle_expires_at,
                s.absolute_expires_at,
                u.username,
                u.display_name,
                u.account_status,
                u.is_locked,
                u.lock_until,
                u.is_blacklisted,
                array_remove(array_agg(r.role_key), NULL) AS roles
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         LEFT JOIN roles r ON r.id = ur.role_id
         WHERE s.id = $1
         GROUP BY s.id, u.id`,
        [sid]
      );
    } catch (error) {
      if (error.code === "22P02") {
        return reply.code(401).send({ error: "INVALID_SESSION" });
      }
      throw error;
    }

    if (result.rowCount === 0) {
      return reply.code(401).send({ error: "INVALID_SESSION" });
    }

    const row = result.rows[0];
    const now = new Date();
    const lockActive = row.lock_until && new Date(row.lock_until) > now;

    if (
      row.revoked_at ||
      new Date(row.idle_expires_at) < now ||
      new Date(row.absolute_expires_at) < now ||
      row.is_blacklisted ||
      row.account_status !== "active" ||
      lockActive
    ) {
      await query("UPDATE user_sessions SET revoked_at = now() WHERE id = $1", [sid]);
      return reply.code(401).send({ error: "SESSION_EXPIRED_OR_REVOKED" });
    }

    const idleExpiresAt = new Date(Date.now() + config.sessionIdleMinutes * 60_000);
    await query(
      "UPDATE user_sessions SET last_seen_at = now(), idle_expires_at = $2 WHERE id = $1",
      [sid, idleExpiresAt]
    );

    request.currentSession = { id: row.session_id, userId: row.user_id };
    request.currentUser = {
      id: row.user_id,
      username: row.username,
      displayName: row.display_name,
      roles: row.roles || []
    };
  });

  app.decorate("requireRoles", (required) => {
    return async (request, reply) => {
      await app.requireAuth(request, reply);
      if (reply.sent) {
        return;
      }
      const hasRole = hasAnyRole(request.currentUser.roles, required);
      if (!hasRole) {
        return reply.code(403).send({ error: "FORBIDDEN" });
      }
    };
  });

  app.register(authRoutes, { prefix: "/auth" });
  app.register(registrationRoutes, { prefix: "/registration" });
  app.register(securityRoutes, { prefix: "/security" });
  app.register(communityRoutes, { prefix: "/community" });
  app.register(facilitiesRoutes, { prefix: "/facilities" });
  app.register(searchRoutes, { prefix: "/search" });
  app.register(assetRoutes, { prefix: "/assets" });

  app.get("/health", async () => ({ ok: true }));

  app.get("/config/public", async () => {
    const hasAssetRoot = await fs
      .access(config.assetStorageRoot)
      .then(() => true)
      .catch(() => false);
    return {
      assetPublicPrefix: config.assetPublicPrefix,
      assetCacheSeconds: config.assetCacheSeconds,
      hasAssetRoot
    };
  });

  app.setErrorHandler((error, request, reply) => {
    if (error?.validation) {
      return reply.code(400).send({
        error: "VALIDATION_FAILED",
        details: error.validation
      });
    }

    if (error?.code === "22P02") {
      return reply.code(400).send({ error: "INVALID_IDENTIFIER_FORMAT" });
    }
    if (error?.code === "23503") {
      return reply.code(409).send({ error: "INVALID_REFERENCE" });
    }
    if (error?.code === "23505") {
      return reply.code(409).send({ error: "CONFLICT" });
    }

    request.log.error(error);
    return reply.code(error.statusCode || 500).send({ error: "INTERNAL_SERVER_ERROR" });
  });

  app.addHook("onClose", async () => {
    redis.disconnect();
  });

  return app;
}
