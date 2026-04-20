import crypto from "node:crypto";
import path from "node:path";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { config } from "../config.js";
import { query } from "../db.js";
import { buildPublicAssetUrl } from "../utils/assets.js";

let queueConnection;
let assetQueue;

export function ensureAssetQueue() {
  if (!assetQueue) {
    queueConnection = new IORedis(config.redisUrl, { maxRetriesPerRequest: null });
    assetQueue = new Queue("asset-processing", { connection: queueConnection });
  }
  return assetQueue;
}

export async function closeAssetQueue() {
  if (assetQueue) {
    await assetQueue.close();
    assetQueue = null;
  }
  if (queueConnection) {
    queueConnection.disconnect();
    queueConnection = null;
  }
}

export function sha256OfBuffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function buildAssetOps(mimeType) {
  if (mimeType.startsWith("image/")) return ["optimize", "thumb_256", "thumb_1024"];
  if (mimeType.startsWith("video/")) return ["video_optimized", "thumb_256", "thumb_1024"];
  if (mimeType.startsWith("audio/")) return ["audio_optimized"];
  return ["optimize"];
}

export function addPublicUrl(relativePath) {
  return buildPublicAssetUrl(config.assetPublicPrefix, relativePath);
}

export async function canManageAsset(assetId, user) {
  const result = await query(
    `SELECT id, owner_id, storage_path, publish_status, processing_status, copyright_notice, license_text
     FROM assets
     WHERE id = $1`,
    [assetId]
  );
  if (result.rowCount === 0) return { error: "ASSET_NOT_FOUND" };
  const asset = result.rows[0];
  const isOwner = asset.owner_id === user.id;
  const isAdmin = user.roles.includes("facilities_admin");
  if (!isOwner && !isAdmin) return { error: "FORBIDDEN" };
  return { asset, isAdmin, isOwner };
}

export function absoluteAssetPath(relativePath) {
  return path.join(config.assetStorageRoot, relativePath);
}
