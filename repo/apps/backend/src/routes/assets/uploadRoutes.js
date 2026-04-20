import fs from "node:fs/promises";
import path from "node:path";
import { query } from "../../db.js";
import { normalizeRelativeAssetPath } from "../../utils/assets.js";
import { config } from "../../config.js";
import { buildAssetOps, ensureAssetQueue, sha256OfBuffer, addPublicUrl } from "../../services/assetRouteService.js";

export function registerAssetUploadRoutes(app) {
  app.post("/upload-metadata", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        required: ["fileName", "mimeType", "contentBase64", "copyrightNotice", "licenseText"],
        properties: {
          fileName: { type: "string", minLength: 1 },
          mimeType: { type: "string", minLength: 1 },
          contentBase64: { type: "string", minLength: 1 },
          copyrightNotice: { type: "string", minLength: 1 },
          licenseText: { type: "string", minLength: 1 }
        }
      }
    }
  }, async (request, reply) => {
    const { fileName, mimeType, contentBase64, copyrightNotice, licenseText } = request.body || {};
    const buffer = Buffer.from(contentBase64, "base64");
    const sha256 = sha256OfBuffer(buffer);

    const isAdmin = request.currentUser.roles.includes("facilities_admin");
    const existing = await query("SELECT id, owner_id, storage_path FROM assets WHERE sha256 = $1", [sha256]);
    if (existing.rowCount > 0) {
      const canRevealIdentity = isAdmin;
      if (canRevealIdentity) {
        return reply.send({ assetId: existing.rows[0].id, deduplicated: true, originalUrl: addPublicUrl(existing.rows[0].storage_path) });
      }
      return reply.send({ accepted: true });
    }

    const fileExt = path.extname(fileName) || ".bin";
    const relPath = normalizeRelativeAssetPath(path.posix.join("original", `${sha256}${fileExt}`));
    const fullPath = path.join(config.assetStorageRoot, relPath);

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);

    const inserted = await query(
      `INSERT INTO assets(owner_id, storage_path, original_name, mime_type, sha256, size_bytes, copyright_notice, license_text, processing_status, publish_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'queued', 'draft')
       RETURNING id`,
      [request.currentUser.id, relPath, fileName, mimeType, sha256, buffer.length, copyrightNotice, licenseText]
    );

    const queue = ensureAssetQueue();
    const operations = buildAssetOps(mimeType);
    const jobs = [];
    for (const op of operations) {
      const jobMeta = await query(
        `INSERT INTO asset_processing_jobs(asset_id, queue_name, status)
         VALUES ($1, $2, 'queued')
         RETURNING id`,
        [inserted.rows[0].id, `asset-processing:${op}`]
      );

      jobs.push({ id: jobMeta.rows[0].id, operation: op });
      await queue.add("process-asset", { assetId: inserted.rows[0].id, operation: op, mimeType }, { jobId: jobMeta.rows[0].id });
    }

    if (isAdmin) {
      return reply.send({ assetId: inserted.rows[0].id, deduplicated: false, jobs, originalUrl: addPublicUrl(relPath) });
    }
    return reply.send({ accepted: true });
  });
}
