import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e', timeout: 90_000, workers: process.env.CI ? 1 : 2, reporter: [['list']],
  use: { baseURL: 'http://localhost:8091', viewport: { width: 1280, height: 800 }, channel: process.env.PW_CHANNEL ?? 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] } },
  webServer: { command: 'node scripts/serve.mjs 8091', url: 'http://localhost:8091', reuseExistingServer: true },
});
