import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir: '.',
 timeout: 60000,
 expect: {timeout: 10000},
 fullyParallel: false,
 workers: 1,
 retries: 0,
 reporter: [['list']],
 use: {
  baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3001',
  headless: true,
  // Use the Chrome already on the machine, so no browser download is needed.
  ...(process.env.E2E_CHROME_PATH?{launchOptions:{executablePath:process.env.E2E_CHROME_PATH}}:{}),
  screenshot: 'only-on-failure',
  video: 'off',
 },
});
