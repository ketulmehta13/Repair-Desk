import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE_URL, E2E_PORT, serverEnvForE2E } from "./tests/e2e/e2e-env";

/**
 * E2E runs against a production build (`next build && next start`) on port 3100,
 * backed by a separate *_e2e database that global-setup migrates and seeds.
 * Every integration uses its mock, so no real WhatsApp/Razorpay/Cloudinary calls happen.
 */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1, // one shared database and one shared demo shop
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: E2E_BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npx next start -p ${E2E_PORT}`,
    url: `${E2E_BASE_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    env: serverEnvForE2E(),
    stdout: "ignore",
    stderr: "pipe",
  },
});
