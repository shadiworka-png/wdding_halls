import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

/** Integration tests that need a running PostgreSQL (DATABASE_URL). */
export default mergeConfig(
  base,
  defineConfig({
    test: {
      include: ["tests/db/**/*.test.ts"],
      fileParallelism: false,
      testTimeout: 20_000,
      // npm run test:coverage — the server code (services, actions, routes'
      // helpers) must stay at 80% of lines or more (Phase 9).
      coverage: {
        provider: "v8",
        include: ["src/server/**/*.ts"],
        reporter: ["text-summary", "html"],
        thresholds: { lines: 80 },
      },
    },
  }),
);
