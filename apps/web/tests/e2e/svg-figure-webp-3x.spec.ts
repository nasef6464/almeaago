import { expect, test } from '@playwright/test';

interface WebpFixtureReport {
  builtOk: boolean;
  fontCssHasWoff2DataUri: boolean;
  fontCssCachedMatch: boolean;
  mimeType: string;
  width: number;
  height: number;
  decodedWidth: number;
  decodedHeight: number;
  sizeBytes: number;
  riffHeader: string;
  webpHeader: string;
  nonWhiteInkPixels: number;
  tajawalReady: boolean;
  foreignNumberRejected: boolean;
  foreignNumbers: string[];
  maliciousSvgRejected: boolean;
  xssTriggered: boolean;
}

test('builds validated Arabic triangle SVG and renders real 3x WebP with embedded Tajawal in Chromium', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/svg-figure-webp-3x.html', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('webp-error')).toHaveCount(0);

  const resultEl = page.getByTestId('webp-result');
  await expect(resultEl).toBeVisible();
  const report = JSON.parse((await resultEl.textContent()) || '{}') as WebpFixtureReport;
  console.log('LIVE_CHROMIUM_WEBP_3X_REPORT:', JSON.stringify(report));

  expect(report.builtOk).toBe(true);
  expect(report.fontCssHasWoff2DataUri).toBe(true);
  expect(report.fontCssCachedMatch).toBe(true);
  expect(report.tajawalReady).toBe(true);
  expect(report.mimeType).toBe('image/webp');
  expect(report.riffHeader).toBe('RIFF');
  expect(report.webpHeader).toBe('WEBP');
  expect(report.width).toBe(1080);
  expect(report.height).toBe(720);
  expect(report.decodedWidth).toBe(1080);
  expect(report.decodedHeight).toBe(720);
  expect(report.sizeBytes).toBeGreaterThan(2000);
  expect(report.sizeBytes).toBeLessThan(250_000);
  expect(report.nonWhiteInkPixels).toBeGreaterThan(1000);
  expect(report.foreignNumberRejected).toBe(true);
  expect(report.foreignNumbers).toEqual(['88']);
  expect(report.maliciousSvgRejected).toBe(true);
  expect(report.xssTriggered).toBe(false);
});
