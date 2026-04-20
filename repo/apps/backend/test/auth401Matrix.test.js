import test from "node:test";
import assert from "node:assert/strict";
import { buildTestApp, ensureBaseRoles, resetDatabase } from "./helpers/integration.js";

let app;

test.before(async () => {
  app = await buildTestApp();
});

test.beforeEach(async () => {
  await resetDatabase();
  await ensureBaseRoles();
});

test.after(async () => {
  if (app) {
    await app.close();
  }
});

test("representative protected routes return 401 when unauthenticated", async () => {
  const checks = [
    ["GET", "/registration/catalog"],
    ["GET", "/security/active-ledger"],
    ["GET", "/community/feed"],
    ["GET", "/facilities/rooms"],
    ["GET", "/search/query"],
    ["GET", "/assets/my/list"]
  ];

  for (const [method, url] of checks) {
    const res = await app.inject({ method, url });
    assert.equal(res.statusCode, 401, `${method} ${url} should return 401`);
  }
});
