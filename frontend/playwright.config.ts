import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4201';
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 60000,
  expect: { timeout: 10000 },
  use: {
    baseURL,
    browserName: 'chromium',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'npm run start -- --host 127.0.0.1 --port 4201 --proxy-config proxy.e2e.conf.json',
    url: baseURL,
    reuseExistingServer: false,
  },
});
