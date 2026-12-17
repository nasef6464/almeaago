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

const staticInfoRoutes = ['/about', '/contact', '/faq', '/privacy', '/terms'];

for (const route of staticInfoRoutes) {
  test(`public static info ${route} has no serious or critical automated WCAG A/AA violations`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.route('**/api/v1/auth/me', (r) => r.fulfill({ status: 401, json: { message: 'unauthenticated' } }));
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  });
}

for (const width of [390, 1440]) {
  test(`public courses listing has no serious or critical axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.route('**/api/v1/auth/me', (r) => r.fulfill({ status: 401, json: { message: 'unauthenticated' } }));
    await page.route('**/api/v1/taxonomy/bootstrap?*', (r) => r.fulfill({ json: { paths: [], subjects: [] } }));
    await page.route('**/api/v1/courses/public?*', (r) => r.fulfill({ json: { items: [{ id: 'c-axe-1', title: 'دورة قدرات', instructorName: 'معلم', thumbnailUrl: '' }] } }));
    await page.goto('/courses');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  });
}
