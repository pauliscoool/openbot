import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './src',
  use: { baseURL: process.env.OPENBOT_WEB_URL ?? 'http://localhost:3000' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
