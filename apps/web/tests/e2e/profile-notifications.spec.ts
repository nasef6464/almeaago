import { expect, test } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

for (const role of ['student', 'parent']) {
  test(`profile offers a real inbox without assuming consent for ${role}`, async ({ page }) => {
    test.setTimeout(90_000);
    await installBaselineMocks(page);
    await page.route('**/api/v1/auth/me', route => route.fulfill({ json: {
      user: { id: 'profile-' + role, name: 'حساب تجربة', email: 'profile@example.test', roles: [role], status: 'active', emailVerified: true },
    } }));
    const writes: string[] = [];
    let preferenceReads = 0;
    await page.route('**/api/v1/notifications/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (route.request().method() !== 'GET') writes.push(path);
      if (path.endsWith('/preferences')) {
        preferenceReads++;
        return route.fulfill({ json: { preferences: { userId:'profile-'+role,parentWhatsAppDigestEnabled: false, revision: 1 } } });
      }
      if (path.endsWith('/learning-reminder-policy')) {
        return route.fulfill({ json: { policy: { enabled: false, timezone: 'Asia/Riyadh', days: [1,3],
          minuteOfDay: 1020, quietStartMinute: 1320, quietEndMinute: 480, maxPerWeek: 2, revision: 0 }, deliveryEnabled: false } });
      }
      if (path.endsWith('/stream')) return route.fulfill({ status: 204 });
      return route.fulfill({ json: { items: [], unreadCount: 0, hasMore: false } });
    });
    await page.goto('/profile', { waitUntil: 'domcontentloaded' });
    const inbox = page.getByRole('link', { name: 'فتح صندوق الإشعارات', exact: true });
    await expect(inbox).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /تذكير تدريب السرعة|تنبيهات الحصص/ })).toHaveCount(0);
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => inbox.evaluate(el => el.getBoundingClientRect().left >= 0 &&
        el.getBoundingClientRect().right <= innerWidth && getComputedStyle(el).direction === 'rtl')).toBe(true);
    }
    await inbox.click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole('region', { name: 'قائمة الإشعارات' })).toBeVisible();
    const digest = page.getByText('تقرير ولي الأمر الأسبوعي عبر واتساب', { exact: true });
    if (role === 'parent') {
      await expect(digest).toBeVisible();
      expect(preferenceReads).toBeGreaterThan(0);
    } else {
      await expect(digest).toHaveCount(0);
      expect(preferenceReads).toBe(0);
    }
    expect(writes).toEqual([]);
  });
}
