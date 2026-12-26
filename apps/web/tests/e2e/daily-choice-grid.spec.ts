import { expect, test } from '@playwright/test';

for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
  test(`daily drill component retains answer layout and completed state at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.route("**/api/v1/auth/me", route => route.fulfill({ status: 401, json: { error: "fixture session not required" } }));
    await page.goto('/tests/e2e/fixtures/daily-choice-grid.html');
    await page.getByTestId('start-daily-drill-btn').click();
    const grid = page.getByRole('group', { name: 'الاختيارات' });
    const buttons = grid.getByRole('button');
    await expect(buttons).toHaveCount(4);
    await expect.poll(() => buttons.evaluateAll(els => {
      const boxes = els.map(el => el.getBoundingClientRect());
      return boxes.every(box => Math.abs(box.width - boxes[0]!.width) < 1 && Math.abs(box.height - boxes[0]!.height) < 1);
    })).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await grid.locator('..').screenshot({ path: testInfo.outputPath(`daily-drill-${width}.png`), animations: 'disabled' });
    for (let i = 0; i < 5; i++) {
      await expect(page.getByText(`السؤال ${i + 1} من 5`, { exact: true })).toBeVisible();
      await page.getByTestId('drill-opt-0').click();
    }
    await expect(page.getByRole('button', { name: 'العودة للوحة التحكم' })).toBeVisible();
    await page.reload();
    await page.getByTestId('start-daily-drill-btn').click();
    await expect(page.getByRole('button', { name: 'العودة للوحة التحكم' })).toBeVisible();
    await expect(grid).toHaveCount(0);
  });
}
