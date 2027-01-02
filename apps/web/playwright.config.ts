import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

function resolveChromiumPath(): string | undefined {
  const envPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }
  return undefined;
}

const localChromiumExecutable = resolveChromiumPath();
const vitePort = /^\d{1,5}$/.test(process.env.PLAYWRIGHT_VITE_PORT ?? '') ? process.env.PLAYWRIGHT_VITE_PORT : '5173';
const defaultBaseUrl = process.env.PLAYWRIGHT_BASE_URL || `http://127.0.0.1:${vitePort}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  // Mocked E2E runs against the Vite dev server: under parallel CI shards
  // the first route paint (cold module transform) routinely exceeds the
  // 5s default, failing heading assertions on pages that then load fine.
  // Assertions are unchanged; only the wait budget matches the harness.
  expect: { timeout: 15_000 },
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
