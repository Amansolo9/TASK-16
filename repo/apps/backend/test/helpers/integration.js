import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import argon2 from "argon2";
import pg from "pg";

const TEST_DB_URL = process.env.TEST_DATABASE_URL || "postgresql://continuum:continuum@localhost:5432/continuum";
const TEST_REDIS_URL = process.env.TEST_REDIS_URL || process.env.REDIS_URL || "redis://localhost:6379";

process.env.NODE_ENV = process.env.NODE_ENV || "development";
process.env.DATABASE_URL = process.env.DATABASE_URL || TEST_DB_URL;
process.env.REDIS_URL = process.env.REDIS_URL || TEST_REDIS_URL;
process.env.APP_DB_ENCRYPTION_KEY = process.env.APP_DB_ENCRYPTION_KEY || "continuum-test-encryption-key-1234567890";
process.env.CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS || "http://localhost:5173";
process.env.CSRF_REQUIRE_ORIGIN_CHECK = process.env.CSRF_REQUIRE_ORIGIN_CHECK || "true";
process.env.BOOTSTRAP_ADMIN_TOKEN = process.env.BOOTSTRAP_ADMIN_TOKEN || "bootstrap-test-token";
process.env.ASSET_STORAGE_ROOT = process.env.ASSET_STORAGE_ROOT || path.join(process.cwd(), ".test-assets");
process.env.ASSET_PUBLIC_PREFIX = process.env.ASSET_PUBLIC_PREFIX || "/local-assets";
process.env.USE_REAL_REDIS = process.env.USE_REAL_REDIS || "true";

const { Pool } = pg;
const pool = new Pool({ connectionString: TEST_DB_URL, allowExitOnIdle: true });

let bootstrapped = false;

export async function bootstrapDatabase() {
  if (bootstrapped) {
    return;
  }
  await fs.mkdir(process.env.ASSET_STORAGE_ROOT, { recursive: true });
  const { runMigrations } = await import("../../src/migrate.js");
  await runMigrations();
  bootstrapped = true;
}

export async function resetDatabase() {
  const tableResult = await pool.query(
    `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename NOT IN ('schema_migrations')`
  );

  const names = tableResult.rows.map((row) => `"${row.tablename}"`);
  if (names.length > 0) {
    await pool.query(`TRUNCATE TABLE ${names.join(", ")} RESTART IDENTITY CASCADE`);
  }
}

export function createRedisMock() {
  const store = new Map();
  const ttl = new Map();
  return {
    async incr(key) {
      const now = Date.now();
      const exp = ttl.get(key);
      if (exp && now >= exp) {
        store.delete(key);
        ttl.delete(key);
      }
      const next = (store.get(key) || 0) + 1;
      store.set(key, next);
      return next;
    },
    async expire(key, seconds) {
      ttl.set(key, Date.now() + seconds * 1000);
      return 1;
    },
    disconnect() {}
  };
}

export async function buildTestApp({ useRealRedis = process.env.USE_REAL_REDIS !== "false" } = {}) {
  await bootstrapDatabase();
  const { buildServer } = await import("../../src/server.js");
  const app = buildServer();
  if (!useRealRedis) {
    const fakeRedis = createRedisMock();
    app.redis.incr = fakeRedis.incr;
    app.redis.expire = fakeRedis.expire;
  } else {
    try {
      await app.redis.flushdb();
    } catch {
      // flushdb is safe to skip when the backing instance disallows it
    }
  }
  await app.ready();
  return app;
}

export async function ensureBaseRoles() {
  const roles = ["staff", "participant", "reviewer", "security_officer", "facilities_admin", "moderator"];
  for (const role of roles) {
    await pool.query(
      `INSERT INTO roles(role_key, role_name)
       VALUES ($1, $2)
       ON CONFLICT (role_key) DO NOTHING`,
      [role, role]
    );
  }
}

export async function createUser({ username, displayName, password = "password123456", mobile = "5550000000", roles = [], accountStatus = "active", badgeCode = null }) {
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const inserted = await pool.query(
    `INSERT INTO users(
      username,
      password_hash,
      password_algo,
      password_params_version,
      display_name,
      mobile_encrypted,
      badge_code,
      account_status,
      password_set_at
    ) VALUES (
      $1, $2, 'argon2id', 1, $3,
      pgp_sym_encrypt($4, $5),
      $6,
      $7,
      now()
    ) RETURNING id`,
    [username, hash, displayName, mobile, process.env.APP_DB_ENCRYPTION_KEY, badgeCode, accountStatus]
  );

  const userId = inserted.rows[0].id;
  for (const role of roles) {
    const roleRow = await pool.query("SELECT id FROM roles WHERE role_key = $1", [role]);
    await pool.query(
      `INSERT INTO user_roles(user_id, role_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [userId, roleRow.rows[0].id]
    );
  }
  return userId;
}

export async function createClassAndSession({
  code = `CLS-${crypto.randomUUID().slice(0, 8)}`,
  title = "Test Class",
  buildingCode = "BLD-A",
  openAt = new Date(Date.now() - 60 * 60 * 1000),
  closeAt = new Date(Date.now() + 24 * 60 * 60 * 1000),
  startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000),
  endsAt = new Date(Date.now() + 3 * 60 * 60 * 1000),
  seatQuota = 40
} = {}) {
  const c = await pool.query(
    `INSERT INTO classes(code, title, description, building_code, registration_open_at, registration_close_at)
     VALUES ($1, $2, 'desc', $3, $4, $5)
     RETURNING id`,
    [code, title, buildingCode, openAt, closeAt]
  );
  const s = await pool.query(
    `INSERT INTO sessions(class_id, starts_at, ends_at, seat_quota)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [c.rows[0].id, startsAt, endsAt, seatQuota]
  );
  return { classId: c.rows[0].id, sessionId: s.rows[0].id };
}

export async function createTeamWithOwner({ ownerId, name = "Team" }) {
  const t = await pool.query(
    "INSERT INTO teams(name, created_by) VALUES ($1, $2) RETURNING id",
    [name, ownerId]
  );
  await pool.query("INSERT INTO team_members(team_id, user_id, role) VALUES ($1, $2, 'owner')", [t.rows[0].id, ownerId]);
  return t.rows[0].id;
}

export async function addTeamMember(teamId, userId, role = "member") {
  await pool.query(
    "INSERT INTO team_members(team_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
    [teamId, userId, role]
  );
}

export async function login(app, { username, password }) {
  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: {
      origin: "http://localhost:5173",
      "content-type": "application/json"
    },
    payload: { username, password }
  });
  const cookie = res.cookies?.[0]?.value
    ? `${res.cookies[0].name}=${res.cookies[0].value}`
    : (res.headers["set-cookie"] || [""])[0].split(";")[0];
  return { res, cookie };
}

export function authHeaders(cookie) {
  return {
    origin: "http://localhost:5173",
    cookie
  };
}

export async function dbQuery(sql, params = []) {
  return pool.query(sql, params);
}

export async function closeTestDatabase() {
  await pool.end();
}
