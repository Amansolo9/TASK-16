import { describe, it, expect, beforeEach, vi } from "vitest";

import { apiRequest, resolveApiBase } from "../../src/lib/http.js";

function jsonResponse(body, { status = 200 } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
    text: async () => JSON.stringify(body)
  };
}

describe("resolveApiBase", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses configured absolute URL as-is when non-localhost", () => {
    vi.stubGlobal("window", { location: { hostname: "localhost", protocol: "http:" } });
    import.meta.env.VITE_API_BASE_URL = "http://api.internal:3000";
    try {
      expect(resolveApiBase()).toBe("http://api.internal:3000");
    } finally {
      import.meta.env.VITE_API_BASE_URL = "";
    }
  });

  it("remaps configured localhost host to browser host when client is remote", () => {
    vi.stubGlobal("window", { location: { hostname: "192.168.1.50", protocol: "http:" } });
    import.meta.env.VITE_API_BASE_URL = "http://localhost:3000";
    try {
      expect(resolveApiBase()).toBe("http://192.168.1.50:3000");
    } finally {
      import.meta.env.VITE_API_BASE_URL = "";
    }
  });

  it("falls back to browser host + VITE_API_PORT when no base is configured", () => {
    vi.stubGlobal("window", { location: { hostname: "10.0.0.5", protocol: "https:" } });
    import.meta.env.VITE_API_BASE_URL = "";
    import.meta.env.VITE_API_PORT = "4000";
    try {
      expect(resolveApiBase()).toBe("https://10.0.0.5:4000");
    } finally {
      import.meta.env.VITE_API_PORT = "3000";
    }
  });
});

describe("apiRequest", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("sets JSON content-type by default when a body is provided", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("http://api.test", "/resource", {
      method: "POST",
      body: JSON.stringify({ x: 1 })
    });

    const [, options] = fetchMock.mock.calls[0];
    expect(options.headers["content-type"]).toBe("application/json");
    expect(options.credentials).toBe("include");
  });

  it("parses JSON success payloads", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ hello: "world" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiRequest("http://api.test", "/hello", { method: "GET" });
    expect(result).toEqual({ hello: "world" });
  });

  it("throws a rich error with status + payload on non-2xx responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "NOPE" }, { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("http://api.test", "/forbidden", { method: "GET" })).rejects.toMatchObject({
      status: 403,
      payload: { error: "NOPE" }
    });
  });

  it("wraps fetch network errors into API_UNREACHABLE", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("http://api.test", "/ping", { method: "GET" })).rejects.toThrow(/API_UNREACHABLE/);
  });

  it("translates AbortError to API_TIMEOUT", async () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    const fetchMock = vi.fn().mockRejectedValue(abort);
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("http://api.test", "/slow", { method: "GET", timeoutMs: 5 })).rejects.toThrow(/API_TIMEOUT/);
  });
});
