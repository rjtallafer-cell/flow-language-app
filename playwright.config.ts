import { defineConfig, devices } from '@playwright/test';

// All browser checks run at phone size (Pixel 7 screen, touch on) against the built app.
const phone = { ...devices['Pixel 7'] };

export default defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
  },
  projects: [
    { name: 'auto', testDir: 'tests/browser', use: phone },
    { name: 'video', testDir: 'tests/proof', use: { ...phone, video: { mode: 'on', size: { width: 412, height: 915 } } } },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
