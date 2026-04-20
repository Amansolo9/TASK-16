import { query } from "../../db.js";
import { addPublicUrl, canManageAsset } from "../../services/assetRouteService.js";

export function registerAssetReadRoutes(app) {
  app.get("/:id", { preHandler: app.requireAuth }, async (request, reply) => {
    const result = await query(
      `SELECT id, owner_id, storage_path, original_name, mime_type, size_bytes,
              copyright_notice, license_text, processing_status, publish_status,
              published_at, created_at, updated_at
       FROM assets
       WHERE id = $1`,
      [request.params.id]
    );
    if (result.rowCount === 0) return reply.code(404).send({ error: "ASSET_NOT_FOUND" });

    const asset = result.rows[0];
    const access = await canManageAsset(asset.id, request.currentUser);
    if (access.error) return reply.code(access.error === "ASSET_NOT_FOUND" ? 404 : 403).send({ error: access.error });

    const derivatives = await query(
      `SELECT id, variant, storage_path, width, height, created_at
       FROM asset_derivatives
       WHERE asset_id = $1
       ORDER BY created_at ASC`,
      [asset.id]
    );

    return {
      asset: { ...asset, originalUrl: addPublicUrl(asset.storage_path) },
      derivatives: derivatives.rows.map((row) => ({ ...row, publicUrl: addPublicUrl(row.storage_path) }))
    };
  });

  app.get("/:id/jobs", { preHandler: app.requireAuth }, async (request, reply) => {
    const access = await canManageAsset(request.params.id, request.currentUser);
    if (access.error) return reply.code(access.error === "ASSET_NOT_FOUND" ? 404 : 403).send({ error: access.error });

    const jobs = await query(
      `SELECT id, queue_name, status, attempts, last_error, created_at, updated_at
       FROM asset_processing_jobs
       WHERE asset_id = $1
       ORDER BY created_at ASC`,
      [request.params.id]
    );
    return { items: jobs.rows };
  });

  app.get("/my/list", { preHandler: app.requireAuth }, async (request) => {
    const isAdmin = request.currentUser.roles.includes("facilities_admin");
    const rows = await query(
      `SELECT id, owner_id, original_name, mime_type, size_bytes, processing_status,
              publish_status, published_at, storage_path, created_at
       FROM assets
       WHERE ($1::boolean = true OR owner_id = $2)
       ORDER BY created_at DESC
       LIMIT 200`,
      [isAdmin, request.currentUser.id]
    );

    return { items: rows.rows.map((row) => ({ ...row, originalUrl: addPublicUrl(row.storage_path) })) };
  });
}
