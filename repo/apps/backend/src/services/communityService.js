import { query } from "../db.js";

async function getRateLimitPolicy(actionKey) {
  const policy = await query(
    "SELECT limit_count, window_seconds FROM rate_limit_policy WHERE action_key = $1 AND enabled = true",
    [actionKey]
  );
  return policy.rowCount ? policy.rows[0] : null;
}

export async function enforceRateLimit(app, actionKey, userId) {
  const policy = await getRateLimitPolicy(actionKey);
  if (!policy) {
    return;
  }

  const key = `rl:${actionKey}:${userId}`;
  const current = await app.redis.incr(key);
  if (current === 1) {
    await app.redis.expire(key, policy.window_seconds);
  }

  if (current > policy.limit_count) {
    throw Object.assign(new Error("RATE_LIMITED"), { code: "RATE_LIMITED" });
  }
}

export async function checkSensitiveTerms(content) {
  const terms = await query("SELECT term FROM sensitive_terms WHERE is_active = true");
  const lowered = content.toLowerCase();
  const matches = terms.rows.filter((row) => lowered.includes(row.term.toLowerCase()));
  return matches.map((m) => m.term);
}

export function canModerate(user) {
  return user.roles.includes("moderator") || user.roles.includes("reviewer");
}
