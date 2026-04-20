import fs from "node:fs/promises";
import { query } from "../../db.js";
import { absoluteAssetPath, canManageAsset } from "../../services/assetRouteService.js";

export function registerAssetManageRoutes(app) {
  app.post("/:id/publish", { preHandler: app.requireAuth }, async (request, reply) => {
    const access = await canManageAsset(request.params.id, request.currentUser);
    if (access.error) return reply.code(access.error === "ASSET_NOT_FOUND" ? 404 : 403).send({ error: access.error });

    const asset = access.asset;
    if (!asset.copyright_notice || !asset.license_text) return reply.code(409).send({ error: "COPYRIGHT_LICENSE_REQUIRED" });
    if (asset.processing_status !== "ready") return reply.code(409).send({ error: "ASSET_NOT_READY_FOR_PUBLISH" });
    if (asset.publish_status === "published") return { ok: true, publishStatus: "published" };

    await query(
      `UPDATE assets
       SET publish_status = 'published', published_at = now(), published_by = $2, updated_at = now()
       WHERE id = $1`,
      [asset.id, request.currentUser.id]
    );
    return { ok: true, publishStatus: "published" };
  });

  app.post("/:id/unpublish", { preHandler: app.requireAuth }, async (request, reply) => {
    const access = await canManageAsset(request.params.id, request.currentUser);
    if (access.error) return reply.code(access.error === "ASSET_NOT_FOUND" ? 404 : 403).send({ error: access.error });
    if (access.asset.publish_status === "draft") return { ok: true, publishStatus: "draft" };

    await query(
      `UPDATE assets
       SET publish_status = 'draft', published_at = NULL, published_by = NULL, updated_at = now()
       WHERE id = $1`,
      [request.params.id]
    );
    return { ok: true, publishStatus: "draft" };
  });

  app.put("/:id/metadata", {
    preHandler: app.requireAuth,
    schema: {
      body: {
        type: "object",
        minProperties: 1,
        properties: {
          originalName: { type: "string" },
          copyrightNotice: { type: "string" },
          licenseText: { type: "string" }
        }
      }
    }
  }, async (request, reply) => {
    const { originalName, copyrightNotice, licenseText } = request.body || {};
    const access = await canManageAsset(request.params.id, request.currentUser);
    if (access.error) return reply.code(access.error === "ASSET_NOT_FOUND" ? 404 : 403).send({ error: access.error });

    const updated = await query(
      `UPDATE assets
       SET original_name = coalesce($2, original_name),
           copyright_notice = coalesce($3, copyright_notice),
           license_text = coalesce($4, license_text),
           updated_at = now()
       WHERE id = $1
       RETURNING id, original_name, copyright_notice, license_text, publish_status, processing_status, updated_at`,
      [request.params.id, originalName, copyrightNotice, licenseText]
    );
    return { asset: updated.rows[0] };
  });

  app.delete("/:id", { preHandler: app.requireAuth }, async (request, reply) => {
    const access = await canManageAsset(request.params.id, request.currentUser);
    if (access.error) return reply.code(access.error === "ASSET_NOT_FOUND" ? 404 : 403).send({ error: access.error });

    const derivativeRows = await query("SELECT storage_path FROM asset_derivatives WHERE asset_id = $1", [request.params.id]);
    const paths = [access.asset.storage_path, ...derivativeRows.rows.map((row) => row.storage_path)].map((p) => absoluteAssetPath(p));

    await query("DELETE FROM assets WHERE id = $1", [request.params.id]);
    await Promise.allSettled(paths.map((target) => fs.unlink(target)));
    return { ok: true };
  });
}
