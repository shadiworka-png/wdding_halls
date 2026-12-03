import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";
import { fileURLToPath } from "node:url";

/**
 * Performance check of hall search at catalogue scale (SPEC §8: search < 1s
 * for 10,000 halls). Needs an EMPTY scratch database in DATABASE_URL; it
 * fills it with 10,000 fictional halls. Run with: npm run test:perf
 */
export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/perf/**/*.test.ts"],
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
});
