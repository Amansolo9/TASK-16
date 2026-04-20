const DEFAULT_TIMEOUT_MS = Number(import.meta.env.VITE_API_TIMEOUT_MS || 10000);

export function resolveApiBase() {
  const configured = String(import.meta.env.VITE_API_BASE_URL || "").trim();
  if (configured) {
    try {
      const configuredUrl = new URL(configured);
      const browserHost = window.location.hostname;
      const isConfiguredLocalhost = ["localhost", "127.0.0.1"].includes(configuredUrl.hostname);
      const isBrowserLocalhost = ["localhost", "127.0.0.1"].includes(browserHost);

      if (isConfiguredLocalhost && !isBrowserLocalhost) {
        configuredUrl.hostname = browserHost;
      }

      return configuredUrl.toString().replace(/\/+$/, "");
    } catch {
      return configured.replace(/\/+$/, "");
    }
  }

  const protocol = window.location.protocol || "http:";
  const host = window.location.hostname || "localhost";
  const apiPort = import.meta.env.VITE_API_PORT || "3000";
  return `${protocol}//${host}:${apiPort}`;
}

export async function apiRequest(apiBase, path, options = {}) {
  const headers = {
    ...(options.headers || {})
  };

  if (options.body !== undefined && !headers["content-type"] && !headers["Content-Type"] && !(options.body instanceof FormData)) {
    headers["content-type"] = "application/json";
  }

  const controller = options.signal ? null : new AbortController();
  const timeoutMs = Number(options.timeoutMs || DEFAULT_TIMEOUT_MS);
  const timeoutId = controller
    ? setTimeout(() => {
        controller.abort(new DOMException("API request timed out", "TimeoutError"));
      }, timeoutMs)
    : null;

  let response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      credentials: "include",
      headers,
      ...options,
      signal: options.signal || controller.signal
    });
  } catch (error) {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    if (error?.name === "AbortError" || error?.name === "TimeoutError") {
      throw new Error(`API_TIMEOUT: Unable to reach ${apiBase} within ${timeoutMs}ms`);
    }
    throw new Error(`API_UNREACHABLE: ${error.message}`);
  }

  if (timeoutId) {
    clearTimeout(timeoutId);
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const details = isJson ? payload.error || JSON.stringify(payload) : payload;
    const error = new Error(`${response.status}: ${details}`);
    error.status = response.status;
    error.payload = isJson ? payload : null;
    throw error;
  }

  return payload;
}
