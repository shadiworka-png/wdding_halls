import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * E2E against a production build: run `npm run build` first, with the
 * database migrated and seeded (see README).
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "ar",
    trace: "off",
    // Optional: point at a preinstalled Chromium instead of `npx playwright install`.
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /home\.spec\.ts/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      MOCK_SMS_OUTBOX: "test-results/sms-outbox.jsonl",
      MOCK_EMAIL_OUTBOX: "test-results/email-outbox.jsonl",
      // The suite signs in far more often than a person would (tests/db covers the limits).
      RATE_LIMITS_DISABLED: "true",
    },
  },
});
