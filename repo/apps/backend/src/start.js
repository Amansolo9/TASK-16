import { pool } from "./db.js";
import { runMigrations } from "./migrate.js";
import { seedBaseData } from "./seed.js";
import { buildServer } from "./server.js";
import { config } from "./config.js";

async function waitForDb() {
  const retries = 30;
  for (let i = 0; i < retries; i += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw new Error("Database did not become available in time");
}

async function main() {
  await waitForDb();
  await runMigrations();
  await seedBaseData();

  const app = buildServer();
  await app.listen({ port: config.port, host: "0.0.0.0" });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
