import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

async function mockLanding(page: import('@playwright/test').Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({ json: { user: null } }));
  await page.route('**/api/v1/taxonomy/bootstrap?*', (route) => route.fulfill({ json: { paths: [], subjects: [] } }));
  await page.route('**/api/v1/content/homepage-settings', (route) => route.fulfill({ json: {} }));
}

for (const width of [390, 1440]) {
  test(`public landing has no serious or critical WCAG A/AA axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockLanding(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  });
}
