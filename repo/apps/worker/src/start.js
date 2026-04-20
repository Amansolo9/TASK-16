import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import pkg from "bullmq";
import IORedis from "ioredis";
import pg from "pg";
import sharp from "sharp";

const { Worker } = pkg;

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
const databaseUrl = process.env.DATABASE_URL || "postgresql://continuum:continuum@localhost:5432/continuum";

const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
const { Pool } = pg;
const db = new Pool({ connectionString: databaseUrl });

const assetsRoot = process.env.ASSET_STORAGE_ROOT || "/app/data/assets";

async function runFfmpeg(args) {
  await new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    proc.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(stderr || `ffmpeg failed with code ${code}`));
    });
  });
}

function extByMime(mimeType, fallback = ".bin") {
  if (mimeType.startsWith("image/")) return ".jpg";
  if (mimeType.startsWith("video/")) return ".mp4";
  if (mimeType.startsWith("audio/")) return ".mp3";
  return fallback;
}

async function insertDerivative(assetId, variant, relPath, width = null, height = null) {
  await db.query(
    `INSERT INTO asset_derivatives(asset_id, variant, storage_path, width, height)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (asset_id, variant)
     DO UPDATE SET storage_path = EXCLUDED.storage_path,
                   width = EXCLUDED.width,
                   height = EXCLUDED.height`,
    [assetId, variant, relPath, width, height]
  );
}

async function reconcileAssetState(assetId) {
  const stats = await db.query(
    `SELECT
        count(*) FILTER (WHERE status = 'failed')::int AS failed,
        count(*) FILTER (WHERE status IN ('queued', 'processing'))::int AS pending
     FROM asset_processing_jobs
     WHERE asset_id = $1`,
    [assetId]
  );

  if (stats.rows[0].failed > 0) {
    await db.query("UPDATE assets SET processing_status = 'failed', updated_at = now() WHERE id = $1", [assetId]);
    return;
  }

  if (stats.rows[0].pending === 0) {
    await db.query("UPDATE assets SET processing_status = 'ready', updated_at = now() WHERE id = $1", [assetId]);
  }
}

async function processImageOperation(asset, operation) {
  const inputPath = path.join(assetsRoot, asset.storage_path);
  const outputDir = path.join(assetsRoot, "derived", asset.id);
  await fs.mkdir(outputDir, { recursive: true });

  if (operation === "optimize") {
    const output = path.join(outputDir, "optimized.webp");
    await sharp(inputPath).rotate().webp({ quality: 82 }).toFile(output);
    await insertDerivative(asset.id, "optimize", path.join("derived", asset.id, "optimized.webp"));
    return;
  }

  const size = operation === "thumb_1024" ? 1024 : 256;
  const output = path.join(outputDir, `${operation}.jpg`);
  await sharp(inputPath)
    .rotate()
    .resize(size, size, { fit: "cover", position: "attention" })
    .jpeg({ quality: operation === "thumb_1024" ? 86 : 80 })
    .toFile(output);
  await insertDerivative(asset.id, operation, path.join("derived", asset.id, `${operation}.jpg`), size, size);
}

async function processVideoOperation(asset, operation) {
  const inputPath = path.join(assetsRoot, asset.storage_path);
  const outputDir = path.join(assetsRoot, "derived", asset.id);
  await fs.mkdir(outputDir, { recursive: true });

  if (operation === "video_optimized") {
    const output = path.join(outputDir, "video_optimized.mp4");
    await runFfmpeg([
      "-y",
      "-i",
      inputPath,
      "-vf",
      "scale='min(1280,iw)':-2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "28",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      output
    ]);
    await insertDerivative(asset.id, operation, path.join("derived", asset.id, "video_optimized.mp4"));
    return;
  }

  const size = operation === "thumb_1024" ? 1024 : 256;
  const output = path.join(outputDir, `${operation}.jpg`);
  await runFfmpeg([
    "-y",
    "-ss",
    "00:00:01",
    "-i",
    inputPath,
    "-frames:v",
    "1",
    "-vf",
    `scale=${size}:${size}:force_original_aspect_ratio=increase,crop=${size}:${size}`,
    output
  ]);
  await insertDerivative(asset.id, operation, path.join("derived", asset.id, `${operation}.jpg`), size, size);
}

async function processAudioOperation(asset) {
  const inputPath = path.join(assetsRoot, asset.storage_path);
  const outputDir = path.join(assetsRoot, "derived", asset.id);
  await fs.mkdir(outputDir, { recursive: true });
  const output = path.join(outputDir, "audio_optimized.mp3");

  await runFfmpeg([
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "128k",
    output
  ]);
  await insertDerivative(asset.id, "audio_optimized", path.join("derived", asset.id, "audio_optimized.mp3"));
}

async function processAssetJob(job) {
  const { assetId, operation, mimeType } = job.data;
  await db.query(
    "UPDATE asset_processing_jobs SET status = 'processing', attempts = attempts + 1, updated_at = now() WHERE id = $1",
    [job.id]
  );

  const result = await db.query(
    `SELECT id, storage_path, mime_type
     FROM assets
     WHERE id = $1`,
    [assetId]
  );

  if (result.rowCount === 0) {
    throw new Error("Asset not found");
  }

  const asset = result.rows[0];
  const type = mimeType || asset.mime_type;

  if (type.startsWith("image/")) {
    await processImageOperation(asset, operation);
  } else if (type.startsWith("video/")) {
    await processVideoOperation(asset, operation);
  } else if (type.startsWith("audio/")) {
    await processAudioOperation(asset);
  } else {
    const inputPath = path.join(assetsRoot, asset.storage_path);
    const outputDir = path.join(assetsRoot, "derived", asset.id);
    await fs.mkdir(outputDir, { recursive: true });
    const output = path.join(outputDir, `optimized${extByMime(type)}`);
    await fs.copyFile(inputPath, output);
    await insertDerivative(asset.id, "optimize", path.join("derived", asset.id, path.basename(output)));
  }

  await db.query("UPDATE asset_processing_jobs SET status = 'completed', updated_at = now() WHERE id = $1", [job.id]);
  await reconcileAssetState(assetId);
}

async function recomputeTrendingAndSuggestions() {
  await db.query("BEGIN");
  try {
    await db.query(
      `INSERT INTO search_suggestions(query_text, use_count, updated_at)
       SELECT query_text, count(*)::int, now()
       FROM search_queries
       WHERE created_at >= now() - interval '30 days'
       GROUP BY query_text
       ON CONFLICT (query_text)
       DO UPDATE SET use_count = EXCLUDED.use_count,
                     updated_at = now()`
    );

    await db.query("DELETE FROM trending_keywords_daily WHERE trend_date = current_date");
    await db.query(
      `WITH tokens AS (
         SELECT lower(regexp_replace(token, '[^a-z0-9]', '', 'g')) AS keyword
         FROM search_queries,
              unnest(regexp_split_to_array(query_text, '\\s+')) AS token
         WHERE created_at >= now() - interval '1 day'
       ), ranked AS (
         SELECT keyword, count(*)::numeric AS score
         FROM tokens
         WHERE length(keyword) > 1
         GROUP BY keyword
         ORDER BY score DESC
         LIMIT 50
       )
       INSERT INTO trending_keywords_daily(trend_date, keyword, score)
       SELECT current_date, keyword, score
       FROM ranked`
    );

    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

const assetWorker = new Worker("asset-processing", processAssetJob, { connection });

assetWorker.on("failed", async (job, err) => {
  if (!job) return;
  await db.query(
    "UPDATE asset_processing_jobs SET status = 'failed', last_error = $2, updated_at = now() WHERE id = $1",
    [job.id, err.message]
  );
  if (job.data?.assetId) {
    await reconcileAssetState(job.data.assetId);
  }
});

const analyticsWorker = new Worker(
  "analytics",
  async () => {
    await recomputeTrendingAndSuggestions();
  },
  { connection }
);

const dailyInterval = setInterval(() => {
  recomputeTrendingAndSuggestions().catch((error) => {
    console.error("Trending recomputation failed", error);
  });
}, 24 * 60 * 60 * 1000);

recomputeTrendingAndSuggestions().catch((error) => {
  console.error("Initial trending recomputation failed", error);
});

console.log("Worker started: listening on asset-processing and analytics queues");

process.on("SIGTERM", async () => {
  clearInterval(dailyInterval);
  await assetWorker.close();
  await analyticsWorker.close();
  await connection.quit();
  await db.end();
  process.exit(0);
});
