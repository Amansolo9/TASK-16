import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testIgnore: ["unit/**"],
  testMatch: /.*\.spec\.js$/,
  timeout: 30_000,
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    cwd: ".",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    env: {
      VITE_API_BASE_URL: "http://127.0.0.1:4173/api"
    }
  }
});
