import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const local = "/opt/pw-browsers/chromium";
export default defineConfig({
  testDir: "tests/browser",
  use: {
    baseURL: "http://127.0.0.1:8123",
    trace: "off",
    launchOptions: existsSync(local) ? { executablePath: local } : {},
  },
  webServer: {
    command: "npm run build:client && tsx scripts/reset-test-db.ts && tsx server/local.ts",
    url: "http://127.0.0.1:8123/health",
    reuseExistingServer: false,
    env: {
      PORT: "8123",
      TECH_CREW_ENV: "local",
      LOCAL_USER: "operator@swimusa.com",
      PHASE0_OPERATORS: "operator@swimusa.com",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://techcrew:techcrew@localhost:5432/techcrew_test",
    },
  },
});
