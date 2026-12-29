import { expect, test } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

const initial = {
  enabled: false, timezone: 'Asia/Riyadh', days: [1, 3], minuteOfDay: 1020,
  quietStartMinute: 1320, quietEndMinute: 480, maxPerWeek: 2, revision: 0,
};

test('student policy previews without a write, persists explicit consent, reloads and cancels', async ({ page }) => {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: {
    user: { id: 'student-policy', name: 'طالب تجربة', email: 'profile@example.test', roles: ['student'], status: 'active', emailVerified: true },
  } }));
  let policy = { ...initial };
  let reads = 0;
  const writes: Record<string, unknown>[] = [];
  const previews: Record<string, unknown>[] = [];
  await page.route('**/api/v1/notifications/me/learning-reminder-policy', route => {
    if (route.request().method() === 'GET') reads++;
    else {
      expect(route.request().method()).toBe('PUT');
      expect(route.request().headers()['x-csrf-token']).toBeTruthy();
      const { expectedRevision, ...settings } = route.request().postDataJSON();
      expect(expectedRevision).toBe(policy.revision);
      writes.push(settings);
      policy = { ...settings, revision: policy.revision + 1 };
    }
    return route.fulfill({ json: { policy, deliveryEnabled: false } });
  });
  await page.route('**/api/v1/notifications/me/learning-reminder-policy/preview', route => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-csrf-token']).toBeTruthy();
    previews.push(route.request().postDataJSON());
    return route.fulfill({ json: { occurrences: ['2026-12-30T14:00:00Z'], deliveryEnabled: false } });
  });
  await page.goto('/profile', { waitUntil: 'domcontentloaded' });
  const card = page.getByRole('region', { name: 'تذكيرات التعلم' });
  const consent = card.getByRole('checkbox', { name: /أوافق على تذكيرات التعلم/ });
  await expect(consent).not.toBeChecked();
  await expect(card.getByText('الموافقة المحفوظة: معطلة')).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => card.evaluate(el => el.getBoundingClientRect().left >= 0 &&
      el.getBoundingClientRect().right <= innerWidth && getComputedStyle(el).direction === 'rtl')).toBe(true);
  }
  await card.getByRole('button', { name: 'معاينة المواعيد' }).click();
  await expect(card.getByText(/معاينة افتراضية/)).toBeVisible();
  expect(previews).toHaveLength(1);
  expect(previews[0].enabled).toBe(true);
  expect(writes).toHaveLength(0);
  await consent.check();
  await expect(card.getByText(/معاينة افتراضية/)).toHaveCount(0);
  await card.getByRole('button', { name: 'حفظ إعدادات التذكيرات' }).click();
  await expect(card.getByText('الموافقة المحفوظة: مفعلة')).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].enabled).toBe(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(consent).toBeChecked();
  await card.getByLabel('المنطقة الزمنية').selectOption('Africa/Cairo');
  await card.getByRole('button', { name: 'إلغاء الموافقة الآن' }).click();
  await expect(card.getByText('الموافقة المحفوظة: معطلة')).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[1].enabled).toBe(false);
  expect(writes[1].timezone).toBe('Asia/Riyadh'); // Unsaved edits must not leak into opt-out.
  expect(reads).toBeGreaterThanOrEqual(2);
});

test('failed GET requires retry, stale revision reconciles instead of showing success', async ({ page }) => {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: {
    user: { id: 'student-policy', name: 'طالب تجربة', email: 'profile@example.test', roles: ['student'], status: 'active', emailVerified: true },
  } }));
  let reads = 0;
  await page.route('**/api/v1/notifications/me/learning-reminder-policy', route => {
    if (route.request().method() === 'PUT') return route.fulfill({ status: 409, json: { message: 'Conflict' } });
    reads++;
    if (reads === 1) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    return route.fulfill({ json: { policy: { ...initial, revision: reads > 2 ? 2 : 0 }, deliveryEnabled: false } });
  });
  await page.goto('/profile', { waitUntil: 'domcontentloaded' });
  const card = page.getByRole('region', { name: 'تذكيرات التعلم' });
  await expect(card.getByRole('alert')).toContainText('تعذر تحميل');
  await expect(card.getByRole('button', { name: 'حفظ إعدادات التذكيرات' })).toHaveCount(0);
  await card.getByRole('button', { name: 'إعادة تحميل الإعدادات' }).click();
  await card.getByRole('checkbox', { name: /أوافق على تذكيرات التعلم/ }).check();
  await card.getByRole('button', { name: 'حفظ إعدادات التذكيرات' }).click();
  await expect(card.getByRole('status')).toContainText('تغيّرت الإعدادات');
  await expect(card.getByRole('checkbox', { name: /أوافق على تذكيرات التعلم/ })).not.toBeChecked();
  await expect(card.getByText('الموافقة المحفوظة: معطلة')).toBeVisible();
  expect(reads).toBe(3);
});

test('parent profile never requests or shows the student policy', async ({ page }) => {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: {
    user: { id: 'parent-policy', name: 'ولي أمر تجربة', email: 'profile@example.test', roles: ['parent'], status: 'active', emailVerified: true },
  } }));
  let policyReads = 0;
  await page.route('**/api/v1/notifications/me/learning-reminder-policy', route => {
    policyReads++;
    return route.fulfill({ json: { policy: initial, deliveryEnabled: false } });
  });
  await page.goto('/profile', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: 'فتح صندوق الإشعارات' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'تذكيرات التعلم' })).toHaveCount(0);
  expect(policyReads).toBe(0);
});
