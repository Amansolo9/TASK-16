function trimSlashes(value) {
  return String(value || "")
    .replace(/\\+/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
}

export function normalizeRelativeAssetPath(relativePath) {
  return trimSlashes(relativePath);
}

export function buildPublicAssetUrl(prefix, relativePath) {
  const cleanPrefix = `/${trimSlashes(prefix)}`;
  const cleanPath = normalizeRelativeAssetPath(relativePath)
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${cleanPrefix}/${cleanPath}`;
}
