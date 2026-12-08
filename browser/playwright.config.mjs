import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '../.local/browser-tests',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  timeout: 30_000,
  expect: {timeout: 5_000},
  reporter: 'list',
  use: {
    browserName: 'chromium',
    viewport: {width: 1280, height: 900},
    timezoneId: 'America/New_York',
    locale: 'en-US',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
