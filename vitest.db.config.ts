import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";

/** Integration tests that need a running PostgreSQL (DATABASE_URL). */
export default mergeConfig(
  base,
  defineConfig({
    test: { include: ["tests/db/**/*.test.ts"], fileParallelism: false, testTimeout: 20_000 },
  }),
);
