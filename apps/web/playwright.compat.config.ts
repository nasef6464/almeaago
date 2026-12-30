import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

const port = /^\d{1,5}$/.test(process.env.PLAYWRIGHT_VITE_PORT ?? '') ?
  process.env.PLAYWRIGHT_VITE_PORT : '5173';
const builtPreview = process.env.PLAYWRIGHT_BUILT_PREVIEW === '1';

// Explicit opt-in verification. The normal CI remains Chromium-only.
// Separate artifact storage prevents collisions with standard test runs.
// Spread the base rather than merging webServer arrays: the preview and
// dev server must never start together on the same port.
export default defineConfig({
  ...base,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: 'list',
  outputDir: '.tmp/playwright-compat-results',
  // For real-route tests against a locally built dist, not fixture HTML pages.
  ...(builtPreview ? { webServer: {
    command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 60_000,
  }} : {}),
  projects: [
    ...(base.projects ?? []),
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
