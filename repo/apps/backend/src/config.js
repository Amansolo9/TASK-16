const encryptionKey = String(process.env.APP_DB_ENCRYPTION_KEY || "").trim();
const nodeEnv = process.env.NODE_ENV || "development";

function parseCsv(value, fallback = []) {
  const raw = String(value || "").trim();
  if (!raw) {
    return fallback;
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function positiveInt(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

function validateEncryptionKey(value) {
  const key = String(value || "").trim();
  const knownWeak = new Set([
    "continuum-local-key",
    "continuum-dev-encryption-key-change-this",
    "replace-with-a-strong-random-key"
  ]);
  if (!key || knownWeak.has(key)) {
    return false;
  }
  if (key.length < 24) {
    return false;
  }
  if (/replace-with|change-this|example-key/i.test(key)) {
    return false;
  }
  return true;
}

if (!validateEncryptionKey(encryptionKey)) {
  throw new Error("APP_DB_ENCRYPTION_KEY must be a strong secret (>=24 chars, non-placeholder)");
}

export const config = {
  nodeEnv,
  port: Number(process.env.PORT || 3000),
  requestBodyLimitBytes: positiveInt(process.env.REQUEST_BODY_LIMIT_BYTES, 64 * 1024 * 1024),
  databaseUrl: process.env.DATABASE_URL || "postgresql://continuum:continuum@localhost:5432/continuum",
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  sessionCookieName: process.env.SESSION_COOKIE_NAME || "continuum_sid",
  sessionCookieSecure: process.env.SESSION_COOKIE_SECURE
    ? process.env.SESSION_COOKIE_SECURE === "true"
    : nodeEnv !== "development",
  sessionCookieSameSite: process.env.SESSION_COOKIE_SAMESITE || "lax",
  sessionIdleMinutes: Number(process.env.SESSION_IDLE_MINUTES || 120),
  sessionAbsoluteMinutes: Number(process.env.SESSION_ABSOLUTE_MINUTES || 720),
  corsAllowedOrigins: parseCsv(process.env.CORS_ALLOWED_ORIGINS, ["http://localhost:5173", "http://127.0.0.1:5173"]),
  csrfRequireOriginCheck: process.env.CSRF_REQUIRE_ORIGIN_CHECK
    ? process.env.CSRF_REQUIRE_ORIGIN_CHECK === "true"
    : true,
  bootstrapAdminToken: String(process.env.BOOTSTRAP_ADMIN_TOKEN || "").trim() || null,
  checkinEarlyWindowMinutes: Number(process.env.CHECKIN_EARLY_WINDOW_MINUTES || 60),
  encryptionKey,
  assetStorageRoot: process.env.ASSET_STORAGE_ROOT || "/app/data/assets",
  assetPublicPrefix: process.env.ASSET_PUBLIC_PREFIX || "/local-assets",
  assetCacheSeconds: Number(process.env.ASSET_CACHE_SECONDS || 300),
  enableDemoSeed: process.env.ENABLE_DEMO_SEED
    ? process.env.ENABLE_DEMO_SEED === "true"
    : nodeEnv === "development",
  hashPolicy: {
    version: Number(process.env.HASH_VERSION || 1),
    memoryCost: Number(process.env.HASH_MEMORY || 19456),
    timeCost: Number(process.env.HASH_TIME_COST || 2),
    parallelism: Number(process.env.HASH_PARALLELISM || 1)
  }
};
