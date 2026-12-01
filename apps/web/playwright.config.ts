import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

function resolveChromiumPath(): string | undefined {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Users/nasef/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe',
    'C:/Users/nasef/AppData/Local/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-win64/chrome-headless-shell.exe',
  ].filter(Boolean);

  for (const c of candidates) {
    if (c && fs.existsSync(c as string)) {
      return c as string;
    }
  }
  return undefined;
}

const localChromiumExecutable = resolveChromiumPath();
const vitePort = /^\d{1,5}$/.test(process.env.PLAYWRIGHT_VITE_PORT ?? '') ? process.env.PLAYWRIGHT_VITE_PORT : '5173';
const defaultBaseUrl = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${vitePort}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: defaultBaseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(localChromiumExecutable
          ? { launchOptions: { executablePath: localChromiumExecutable } }
          : {}),
      },
    },
  ],
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${vitePort} --strictPort`,
    url: defaultBaseUrl,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
