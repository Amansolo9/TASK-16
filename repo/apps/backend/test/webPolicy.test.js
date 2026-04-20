import test from "node:test";
import assert from "node:assert/strict";
import { isOriginAllowed, isStateChangingMethod, normalizeOrigin, originFromRequest, validateOriginPolicy } from "../src/utils/webPolicy.js";

test("allows configured origin and rejects others", () => {
  const allowed = ["http://localhost:5173", "http://127.0.0.1:5173"];
  assert.equal(isOriginAllowed("http://localhost:5173", allowed), true);
  assert.equal(isOriginAllowed("http://evil.local", allowed), false);
});

test("extracts origin from referer when origin header is missing", () => {
  const derived = originFromRequest({ referer: "http://localhost:5173/registration" });
  assert.equal(derived, "http://localhost:5173");
});

test("normalizes invalid origin to null", () => {
  assert.equal(normalizeOrigin("notaurl"), null);
});

test("state-changing method detection", () => {
  assert.equal(isStateChangingMethod("POST"), true);
  assert.equal(isStateChangingMethod("GET"), false);
  assert.equal(isStateChangingMethod("OPTIONS"), false);
});

test("csrf/origin validation allows configured origin and blocks disallowed origins", () => {
  const allowedOrigins = ["http://localhost:5173"];

  const allowed = validateOriginPolicy({
    method: "POST",
    url: "/registration/register",
    headers: { origin: "http://localhost:5173" },
    allowedOrigins,
    assetPublicPrefix: "/local-assets",
    csrfEnabled: true
  });
  assert.equal(allowed, null);

  const disallowed = validateOriginPolicy({
    method: "POST",
    url: "/registration/register",
    headers: { origin: "http://evil.local" },
    allowedOrigins,
    assetPublicPrefix: "/local-assets",
    csrfEnabled: true
  });
  assert.equal(disallowed, "ORIGIN_NOT_ALLOWED");
});

test("csrf/origin validation rejects missing origin for state-changing routes", () => {
  const result = validateOriginPolicy({
    method: "POST",
    url: "/community/posts",
    headers: {},
    allowedOrigins: ["http://localhost:5173"],
    assetPublicPrefix: "/local-assets",
    csrfEnabled: true
  });

  assert.equal(result, "CSRF_ORIGIN_REQUIRED");
});
