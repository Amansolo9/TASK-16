import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

const isVitest = Boolean(process.env.VITEST);

export default defineConfig({
  plugins: [svelte({ hot: false })],
  ...(isVitest ? { resolve: { conditions: ["browser"] } } : {}),
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/unit/setup.js"],
    include: ["tests/unit/**/*.test.js"],
    server: {
      deps: {
        inline: [/svelte/, /@testing-library\/svelte/]
      }
    }
  }
});
