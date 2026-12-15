import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./scripts",
  testMatch: /record-demo\.spec\.ts/,
  timeout: 120_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: process.env.DEMO_BASE_URL || "http://127.0.0.1:3000",
    actionTimeout: 10_000,
    channel: "chrome",
    headless: true,
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
    permissions: ["notifications"],
    video: {
      mode: "on",
      size: { width: 1080, height: 1920 },
    },
    launchOptions: {
      slowMo: 40,
    },
  },
  outputDir: "demo-videos/.pw-tmp",
});
