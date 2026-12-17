import { expect, test } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

const student = { id: 'student-redeem-f05', name: 'طالب تجريبي', email: 'redeem@example.com', role: 'student', roles: ['student'], status: 'active', emailVerified: true };
const csrfToken = 'csrf-f05';
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

for (const legacyPath of ['/pricing', '/memberships']) {
  test(`legacy ${legacyPath} opens the courses catalog without tier cards`, async ({ page }) => {
    await installBaselineMocks(page);
    await page.route('**/api/v1/auth/me', route => route.fulfill(json({}, 401)));
    await page.route('**/api/v1/courses/public**', route => route.fulfill(json({ courses: [] })));
    await page.goto(legacyPath);
    await expect(page).toHaveURL(/\/courses$/);
    await expect(page.getByRole('heading', { name: 'الدورات المتاحة', exact: true })).toBeVisible();
    await expect(page.getByText('باقة التأسيس الذكي', { exact: true })).toHaveCount(0);
  });
}

test('redeem preserves empty validation, server rejection and accepted school codes', async ({ page }) => {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => route.fulfill(json({ user: student })));
  await page.route('**/api/v1/auth/csrf', route => route.fulfill(json({ csrfToken })));
  const seen: string[] = [];
  await page.route('**/api/v1/commerce/access-codes/redeem', route => {
    const code = route.request().postDataJSON().code;
    seen.push(code);
    return route.fulfill(code === 'SCHOOL-F05'
      ? json({ accessCode: { id: 'code-f05' }, entitlement: { id: 'ent-f05' } })
      : json({ message: 'رمز التفعيل غير صالح.' }, 400));
  });
  await page.goto('/pricing#vouchers');
  await expect(page).toHaveURL(/\/redeem$/);
  await expect(page.getByRole('heading', { name: 'تفعيل كود' })).toBeVisible();
  const field = page.getByRole('textbox', { name: 'كود التفعيل' });
  const button = page.getByRole('button', { name: 'تفعيل الكود', exact: true });
  await button.click();
  await expect(page.getByRole('alert').filter({ hasText: 'الرجاء إدخال رمز تفعيل صحيح.' })).toBeVisible();
  expect(seen).toEqual([]);
  await field.fill('INVALID-F05');
  await button.click();
  await expect(page.getByRole('alert').filter({ hasText: 'رمز التفعيل غير صالح.' })).toBeVisible();
  await field.fill('  SCHOOL-F05  ');
  await button.click();
  await expect(page.getByRole('status').filter({ hasText: 'تم تفعيل رمز الوصول بنجاح' })).toBeVisible();
  await expect(field).toHaveValue('');
  expect(seen).toEqual(['INVALID-F05', 'SCHOOL-F05']);
});

test('checkout does not render or request a commercial product for a retired tier URL', async ({ page }) => {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => route.fulfill(json({ user: student })));
  const productRequests: string[] = [];
  page.on('request', r => { if (/\/api\/v1\/commerce\/(?:catalog\/(?:products|memberships)|checkout\/requests)/.test(r.url())) productRequests.push(r.url()); });
  await page.goto('/checkout?tier=foundation&cycle=annual');
  await expect(page.getByText('لم يتم العثور على منتج تجاري مسجل لهذه الدورة أو المحتوى.')).toBeVisible();
  expect(productRequests).toEqual([]);
});

test('replaying an already-redeemed code shows the idempotent Arabic notice', async ({ page }) => {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => route.fulfill(json({ user: student })));
  await page.route('**/api/v1/auth/csrf', route => route.fulfill(json({ csrfToken })));
  let calls = 0;
  await page.route('**/api/v1/commerce/access-codes/redeem', route => {
    calls += 1;
    return route.fulfill(json({
      accessCode: { id: 'code-f05' },
      entitlement: { id: 'ent-f05' },
      alreadyRedeemed: true,
    }));
  });
  await page.goto('/pricing#vouchers');
  await expect(page).toHaveURL(/\/redeem$/);
  await page.getByRole('textbox', { name: 'كود التفعيل' }).fill('SCHOOL-F05');
  await page.getByRole('button', { name: 'تفعيل الكود', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'هذا الكود مفعل على حسابك بالفعل.' })).toBeVisible();
  await expect(page.getByText('تم تفعيل رمز الوصول بنجاح', { exact: false })).toHaveCount(0);
  expect(calls).toBe(1);
});
