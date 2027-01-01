import { createRequire } from 'node:module';
import path from 'node:path';

const WEB_DIR = 'c:\\almeaago\\almeaa-qf-combo-1231\\apps\\web';
const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { defineConfig, devices } = require('@playwright/test');

const shimConfig = 'C:\\Users\\nasef\\.gemini\\antigravity\\brain\\51ca4687-688f-40e8-96c3-0b99eb8366f4\\scratch\\vite-case-shim-combo.config.mjs';
const baseUrl = 'http://127.0.0.1:14231';

export default defineConfig({
  testDir: path.join(WEB_DIR, 'tests', 'e2e'),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: baseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node "${path.join(WEB_DIR, 'node_modules', 'vite', 'bin', 'vite.js')}" --config "${shimConfig}"`,
    cwd: WEB_DIR,
    url: baseUrl,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
