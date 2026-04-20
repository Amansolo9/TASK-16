export function parseAllowedOrigins(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function normalizeOrigin(raw) {
  try {
    return new URL(String(raw)).origin;
  } catch {
    return null;
  }
}

export function originFromRequest(headers) {
  if (headers?.origin) {
    return normalizeOrigin(headers.origin);
  }

  if (headers?.referer) {
    return normalizeOrigin(headers.referer);
  }

  return null;
}

export function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) {
    return false;
  }
  const normalizedOrigin = normalizeOrigin(origin);
  const normalizedAllowlist = (allowedOrigins || [])
    .map((item) => normalizeOrigin(item))
    .filter(Boolean);
  return normalizedAllowlist.includes(normalizedOrigin);
}

export function isStateChangingMethod(method) {
  const safe = new Set(["GET", "HEAD", "OPTIONS"]);
  return !safe.has(String(method || "").toUpperCase());
}

export function validateOriginPolicy({ method, url, headers, allowedOrigins, assetPublicPrefix, csrfEnabled }) {
  if (!csrfEnabled) {
    return null;
  }
  if (!isStateChangingMethod(method)) {
    return null;
  }
  const prefix = `${String(assetPublicPrefix || "").replace(/\/+$/, "")}/`;
  if (String(url || "").startsWith("/auth/bootstrap/first-facilities-admin")) {
    return null;
  }
  if (String(url || "").startsWith(prefix)) {
    return null;
  }

  const origin = originFromRequest(headers);
  if (!origin) {
    return "CSRF_ORIGIN_REQUIRED";
  }
  if (!isOriginAllowed(origin, allowedOrigins)) {
    return "ORIGIN_NOT_ALLOWED";
  }
  return null;
}
