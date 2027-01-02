import { expect, test } from '@playwright/test';

const courseId = 'course-guest';
const productId = 'product-guest';
const learner = {
  id: 'learner-checkout', name: 'طالب تجريبي', email: 'checkout@example.test',
  role: 'student', roles: ['student'], status: 'active', emailVerified: true, avatarUrl: '',
};

for (const width of [390, 820, 1440]) {
  test(`guest course checkout survives login at ${width}px RTL`, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    let signedIn = false;
    let purchaseWrites = 0;
    let accessReads = 0;
    await page.route('**/api/v1/auth/me', route =>
      route.fulfill({ json: { user: signedIn ? learner : null } }));
    await page.route('**/api/v1/auth/csrf', route =>
      route.fulfill({ json: { csrfToken: 'csrf-test' } }));
    await page.route('**/api/v1/auth/login', route => {
      signedIn = true;
      return route.fulfill({ json: { user: learner, csrfToken: 'csrf-test' } });
    });
    await page.route('**/api/v1/taxonomy/bootstrap?*', route =>
      route.fulfill({ json: { paths: [], subjects: [] } }));
    await page.route('**/api/v1/commerce/catalog/payment-options', route =>
      route.fulfill({ json: { methods: ['transfer'], gatewayMode: 'manual_review' } }));
    await page.route(`**/api/v1/commerce/access/courses/${courseId}`, route => {
      accessReads += 1;
      return route.fulfill({
        json: { access: { productId, configured: true, allowed: false, reason: 'paid_required' } },
      });
    });
    await page.route(`**/api/v1/commerce/catalog/products/${productId}`, route =>
      route.fulfill({
        json: { product: { id: productId, code: 'COURSE-GUEST', name: 'دورة تجريبية',
          productType: 'course', courseId, description: '', accessMode: 'paid',
          priceMinor: 15000, currency: 'SAR', status: 'active', isVisible: true, revision: 1 } },
      }));
    await page.route('**/api/v1/commerce/checkout/requests**', route => {
      if (route.request().method() !== 'GET') {
        purchaseWrites += 1;
        return route.fulfill({ status: 403, json: { message: 'Purchase forbidden in login regression' } });
      }
      const q = new URL(route.request().url()).searchParams;
      return route.fulfill({ json: { items: [], page: Number(q.get('page')) || 1,
        limit: Number(q.get('limit')) || 50, hasMore: false, total: 0 } });
    });

    const destination = '/course/course-guest?tab=tests';
    const checkout = '/checkout?' + new URLSearchParams({ courseId, returnTo: destination }).toString() + '#checkout';
    await page.goto(checkout, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'يلزم تسجيل الدخول لإتمام عملية الشراء' })).toBeVisible();
    expect(accessReads).toBe(0);

    await page.getByRole('link', { name: 'تسجيل الدخول / إنشاء حساب' }).click();
    await expect(page).toHaveURL(url => url.pathname === '/login');
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(checkout);
    await page.locator('#smart-login-input').fill(learner.email);
    await page.locator('#smart-login-password').fill('Synthetic-checkout-1!');
    await page.locator('#smart-login-submit').click();

    await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === checkout);
    await expect(page.getByRole('heading', { name: 'طلب شراء دورة تجريبية' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'العودة إلى الدورة' })).toHaveAttribute('href', destination);
    expect(accessReads).toBeGreaterThan(0);
    expect(purchaseWrites).toBe(0);
  });
}
