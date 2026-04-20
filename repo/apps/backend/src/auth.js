import crypto from "node:crypto";
import argon2 from "argon2";
import { config } from "./config.js";
import { query } from "./db.js";

function minutesFromNow(minutes) {
  return new Date(Date.now() + minutes * 60_000);
}

export async function createSession(userId) {
  const sid = crypto.randomUUID();
  const now = new Date();
  const idleExpiresAt = minutesFromNow(config.sessionIdleMinutes);
  const absoluteExpiresAt = minutesFromNow(config.sessionAbsoluteMinutes);

  await query(
    `INSERT INTO user_sessions(
      id,
      user_id,
      created_at,
      last_seen_at,
      idle_expires_at,
      absolute_expires_at
    ) VALUES ($1, $2, $3, $3, $4, $5)`,
    [sid, userId, now, idleExpiresAt, absoluteExpiresAt]
  );

  return sid;
}

export async function revokeSession(sessionId) {
  await query("UPDATE user_sessions SET revoked_at = now() WHERE id = $1", [sessionId]);
}

export async function revokeAllSessionsForUser(userId) {
  await query("UPDATE user_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
}

export async function verifyPasswordAndUpgrade(user, password) {
  const ok = await argon2.verify(user.password_hash, password);
  if (!ok) {
    return false;
  }

  if (user.password_params_version < config.hashPolicy.version) {
    const nextHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: config.hashPolicy.memoryCost,
      timeCost: config.hashPolicy.timeCost,
      parallelism: config.hashPolicy.parallelism
    });

    await query(
      `UPDATE users
       SET password_hash = $1,
           password_algo = 'argon2id',
           password_params_version = $2,
           updated_at = now()
       WHERE id = $3`,
      [nextHash, config.hashPolicy.version, user.id]
    );
  }

  return true;
}

export function setSessionCookie(reply, sid) {
  reply.setCookie(config.sessionCookieName, sid, {
    httpOnly: true,
    secure: config.sessionCookieSecure,
    sameSite: config.sessionCookieSameSite,
    path: "/"
  });
}

export function clearSessionCookie(reply) {
  reply.clearCookie(config.sessionCookieName, {
    secure: config.sessionCookieSecure,
    sameSite: config.sessionCookieSameSite,
    path: "/"
  });
}
