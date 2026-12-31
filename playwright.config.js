import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.js",
  workers: 1,
  timeout: 90000,
  use: {
    actionTimeout: 10000,
    baseURL: "http://127.0.0.1:4269/FrameCheck/",
    launchOptions: {
      executablePath: process.env.BROWSER_PATH,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    },
  },
  webServer: {
    command: "node scripts/serve.js",
    url: "http://127.0.0.1:4269/FrameCheck/",
    reuseExistingServer: true,
  },
});
