import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  authHeaders,
  buildTestApp,
  createUser,
  dbQuery,
  ensureBaseRoles,
  login,
  resetDatabase
} from "./helpers/integration.js";

let app;

test.before(async () => {
  app = await buildTestApp();
});

test.beforeEach(async () => {
  await resetDatabase();
  await ensureBaseRoles();
});

test.after(async () => {
  await app.close();
});

function randomSha() {
  return crypto.createHash("sha256").update(crypto.randomUUID()).digest("hex");
}

test("asset ownership controls access to details and jobs", async () => {
  const ownerId = await createUser({ username: "asset-owner", displayName: "Asset Owner", roles: ["participant"] });
  await createUser({ username: "asset-admin", displayName: "Asset Admin", roles: ["facilities_admin"] });
  await createUser({ username: "asset-outsider", displayName: "Asset Outsider", roles: ["participant"] });

  const inserted = await dbQuery(
    `INSERT INTO assets(
      owner_id, storage_path, original_name, mime_type, sha256, size_bytes,
      copyright_notice, license_text, processing_status, publish_status
    ) VALUES (
      $1, 'original/test-file.jpg', 'test-file.jpg', 'image/jpeg', $2, 2048,
      'copyright', 'cc-by', 'queued', 'draft'
    ) RETURNING id`,
    [ownerId, randomSha()]
  );
  const assetId = inserted.rows[0].id;

  await dbQuery(
    `INSERT INTO asset_processing_jobs(asset_id, queue_name, status)
     VALUES ($1, 'asset-processing:optimize', 'queued')`,
    [assetId]
  );

  const owner = await login(app, { username: "asset-owner", password: "password123456" });
  const admin = await login(app, { username: "asset-admin", password: "password123456" });
  const outsider = await login(app, { username: "asset-outsider", password: "password123456" });

  const ownerView = await app.inject({ method: "GET", url: `/assets/${assetId}`, headers: authHeaders(owner.cookie) });
  assert.equal(ownerView.statusCode, 200);
  assert.equal(ownerView.json().asset.id, assetId);

  const outsiderView = await app.inject({ method: "GET", url: `/assets/${assetId}`, headers: authHeaders(outsider.cookie) });
  assert.equal(outsiderView.statusCode, 403);

  const adminJobs = await app.inject({ method: "GET", url: `/assets/${assetId}/jobs`, headers: authHeaders(admin.cookie) });
  assert.equal(adminJobs.statusCode, 200);
  assert.equal(adminJobs.json().items.length, 1);
});

test("publish flow requires ready assets and updates publish lifecycle", async () => {
  const ownerId = await createUser({ username: "pub-owner", displayName: "Publish Owner", roles: ["participant"] });
  await createUser({ username: "pub-outsider", displayName: "Publish Outsider", roles: ["participant"] });

  const inserted = await dbQuery(
    `INSERT INTO assets(
      owner_id, storage_path, original_name, mime_type, sha256, size_bytes,
      copyright_notice, license_text, processing_status, publish_status
    ) VALUES (
      $1, 'original/pub-file.mp4', 'pub-file.mp4', 'video/mp4', $2, 4096,
      'copyright', 'license', 'queued', 'draft'
    ) RETURNING id`,
    [ownerId, randomSha()]
  );
  const assetId = inserted.rows[0].id;

  const owner = await login(app, { username: "pub-owner", password: "password123456" });
  const outsider = await login(app, { username: "pub-outsider", password: "password123456" });

  const blocked = await app.inject({
    method: "POST",
    url: `/assets/${assetId}/publish`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(blocked.statusCode, 409);
  assert.equal(blocked.json().error, "ASSET_NOT_READY_FOR_PUBLISH");

  await dbQuery("UPDATE assets SET processing_status = 'ready' WHERE id = $1", [assetId]);

  const forbidden = await app.inject({
    method: "POST",
    url: `/assets/${assetId}/publish`,
    headers: { ...authHeaders(outsider.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(forbidden.statusCode, 403);

  const publish = await app.inject({
    method: "POST",
    url: `/assets/${assetId}/publish`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(publish.statusCode, 200);
  assert.equal(publish.json().publishStatus, "published");

  const db = await dbQuery("SELECT publish_status, published_by, published_at FROM assets WHERE id = $1", [assetId]);
  assert.equal(db.rows[0].publish_status, "published");
  assert.equal(db.rows[0].published_by, ownerId);
  assert.ok(db.rows[0].published_at);

  const idempotent = await app.inject({
    method: "POST",
    url: `/assets/${assetId}/publish`,
    headers: { ...authHeaders(owner.cookie), "content-type": "application/json" },
    payload: {}
  });
  assert.equal(idempotent.statusCode, 200);
  assert.equal(idempotent.json().publishStatus, "published");
});

test("static asset route denies draft files and serves published files", async () => {
  const ownerId = await createUser({ username: "asset-static-owner", displayName: "Static Owner", roles: ["participant"] });

  const relPath = `original/static-${crypto.randomUUID()}.txt`;
  const fullPath = path.join(process.env.ASSET_STORAGE_ROOT, relPath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, "asset-body", "utf8");

  const inserted = await dbQuery(
    `INSERT INTO assets(
      owner_id, storage_path, original_name, mime_type, sha256, size_bytes,
      copyright_notice, license_text, processing_status, publish_status
    ) VALUES (
      $1, $2, 'static.txt', 'text/plain', $3, 10,
      'copyright', 'license', 'ready', 'draft'
    ) RETURNING id`,
    [ownerId, relPath, randomSha()]
  );

  const draftRead = await app.inject({
    method: "GET",
    url: `/local-assets/${relPath}`
  });
  assert.equal(draftRead.statusCode, 404);

  await dbQuery("UPDATE assets SET publish_status = 'published', published_at = now() WHERE id = $1", [inserted.rows[0].id]);

  const publishedRead = await app.inject({
    method: "GET",
    url: `/local-assets/${relPath}`
  });
  assert.equal(publishedRead.statusCode, 200);
  assert.equal(publishedRead.body, "asset-body");
});
