const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./tests",
  testIgnore: /satellite-worker\.test\.js/,
  timeout: 45000,
  expect: { timeout: 8000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    channel: "chrome",
    viewport: { width: 1366, height: 1024 },
  },
  webServer: {
    command: "python3 -m http.server 4173",
    url: "http://127.0.0.1:4173/app.html",
    reuseExistingServer: true,
    timeout: 15000,
  },
});
