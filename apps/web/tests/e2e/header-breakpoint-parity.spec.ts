import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

const paths = ['مسار القدرات العامة بمحتوى متدرج', 'مسار التحصيلي العلمي للمرحلة الثانوية', 'مسار مهارات القراءة والاستيعاب'].map((name, i) => ({
  id: `header-path-${i}`,
  code: `header-path-${i}`,
  name,
  sortOrder: i,
  isActive: true,
  showInNavbar: true,
}));
const studentName = 'طالب تجريبي باسم طويل لاختبار التخطيط';
async function prepareHeader(page: Page, signedIn = false) {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.protocol === 'data:' ? route.fallback() : route.abort();
  });
  await page.route('**/api/v1/auth/me', route => signedIn
    ? json(route, { user: { id: 'student-header', email: 'student@example.invalid', name: studentName, role: 'student', roles: ['student'], status: 'active', emailVerified: true } })
    : json(route, { error: { message: 'unauthenticated' } }, 401));
  await page.route('**/api/v1/taxonomy/bootstrap**', route => json(route, { paths, levels: [], subjects: [] }));
  await page.route('**/api/v1/content/homepage-settings', route => json(route, {}));
  await page.route('**/api/v1/courses/public**', route => json(route, { items: [] }));
}

const topmost = (target: Locator) => target.evaluate(element => {
  const rect = element.getBoundingClientRect();
  return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
});

for (const signedIn of [false, true]) {
  test(`mobile menu can be closed by touch and Escape (${signedIn ? 'student' : 'guest'})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 880 }, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await prepareHeader(page, signedIn);
      await page.goto('/');
      const open = page.getByRole('button', { name: 'فتح القائمة', exact: true });
      const drawer = page.getByRole('navigation', { name: 'قائمة التنقل الكاملة', exact: true });
      await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي', exact: true })).toBeHidden();
      await open.tap();
      await expect(drawer.getByRole('link', { name: paths[0].name, exact: true })).toBeVisible();
      const close = page.getByRole('button', { name: 'إغلاق القائمة', exact: true });
      await expect.poll(() => topmost(close)).toBe(true);
      await close.tap();
      await expect(drawer).toBeHidden();
      await open.press('Enter');
      await expect(drawer).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(open).toBeFocused();
    } finally {
      await context.close();
    }
  });
}

test('desktop nav fits the space between branding and tools and More stays dismissible', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 560 }, hasTouch: true });
  try {
    const page = await context.newPage();
    await prepareHeader(page, true);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'التنقل الرئيسي', exact: true });
    const more = nav.getByRole('button', { name: 'المزيد', exact: true });
    const account = page.getByRole('button', { name: 'قائمة المستخدم', exact: true });
    await expect(account).toBeVisible();
    for (const width of [1280, 1366, 1440, 1536, 1920]) {
      await page.setViewportSize({ width, height: 560 });
      await expect(more).toBeVisible();
      await expect.poll(() => nav.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const controls = Array.from(element.children)
          .filter(child => getComputedStyle(child).visibility === 'visible')
          .map(child => child.matches('a,button') ? child : child.querySelector('a,button'))
          .filter((child): child is Element => child !== null);
        return controls.length > 0 && controls.every(control => {
          const hit = control.getBoundingClientRect();
          return hit.left >= bounds.left - 0.5 && hit.right <= bounds.right + 0.5
            && control.contains(document.elementFromPoint(hit.x + hit.width / 2, hit.y + hit.height / 2));
        });
      })).toBe(true);
      await expect.poll(() => topmost(account)).toBe(true);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    const drawer = page.getByRole('navigation', { name: 'قائمة التنقل الكاملة', exact: true });
    const close = drawer.getByRole('button', { name: 'إغلاق القائمة', exact: true });
    const header = page.locator('header').first();
    const before = await header.boundingBox();
    await more.click();
    await expect(drawer).toBeVisible();
    expect(await header.boundingBox()).toEqual(before);
    const panel = await drawer.boundingBox();
    expect(panel?.y).toBeGreaterThanOrEqual(before!.height - 1);
    expect(panel?.width).toBeLessThan(600);
    await expect(close).toBeFocused();
    await expect(drawer.getByRole('link', { name: paths[2].name, exact: true })).toHaveAttribute('href', `/category/${paths[2].id}`);
    await drawer.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => topmost(close)).toBe(true);
    await close.click();
    await expect(drawer).toBeHidden();
    await expect(more).toBeFocused();
    await more.tap();
    await close.tap();
    await expect(drawer).toBeHidden();
    await expect(more).toBeFocused();
    await more.press('Enter');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(more).toBeFocused();
  } finally {
    await context.close();
  }
});

test('student membership actions stay in the account menu at all widths', async ({ page }) => {
  await prepareHeader(page, true);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const account = page.getByRole('button', { name: 'قائمة المستخدم' });
    const badge = page.getByRole('button', { name: 'حساب تجريبي مجاني', exact: true });
    await expect(account).toBeVisible();
    await expect(badge).toBeHidden();
    await account.click();
    await badge.click();
    const school = page.getByRole('link', { name: 'كود مدرسة', exact: true });
    await expect(school).toHaveAttribute('href', '/redeem');
    await expect.poll(() => topmost(school)).toBe(true);
    await expect(page.locator('header').first().getByRole('link', { name: 'تصفح الدورات', exact: true })).toHaveAttribute('href', '/courses');
    await page.keyboard.press('Escape');
    await expect(account).toBeFocused();
  }
});

test('admin account pill opens profile with pointer and keyboard', async ({ page }) => {
  await prepareHeader(page);
  await page.route('**/api/v1/auth/me', route => json(route, {
    user: { id: 'admin-header', email: 'admin@example.invalid', name: 'مدير المنصة العام', role: 'admin', roles: ['admin'], status: 'active', emailVerified: true },
  }));
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const method of ['keyboard', 'pointer']) {
    await page.goto('/admin-dashboard/taxonomy');
    const profile = page.getByRole('link', { name: 'الملف الشخصي — مدير المنصة العام' });
    await expect(profile).toHaveCSS('cursor', 'pointer');
    if (method === 'keyboard') await profile.press('Enter');
    else await profile.click();
    await expect(page).toHaveURL(/\/profile$/);
  }
});

for (const width of [390, 768, 820, 1024, 1279]) {
  test(`compact menu is the only navigation and the header never overflows at ${width}px`, async ({ page }) => {
    await prepareHeader(page, true);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'فتح القائمة', exact: true })).toBeVisible();
    const header = page.locator('header').first();
    await expect.poll(() => header.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('More opens the Tahsili path, its subjects and its distinct mock exam destination', async ({ page }) => {
  const tahsili = 'd242dd63-2c42-54e1-81da-37322e5234a7';
  const qudrat = '018f0000-0000-7000-8000-000000000030';
  await prepareHeader(page);
  const catalog = [
    { id: qudrat, code: 'qudrat', name: 'القدرات', sortOrder: 0 },
    ...paths.map((path, index) => ({ ...path, name: 'مسار إضافي للمراجعة والتدريب ' + index })),
    { id: tahsili, code: 'tahsili', name: 'التحصيلي', sortOrder: 9 },
  ];
  await page.route('**/api/v1/taxonomy/bootstrap**', route => json(route, {
    paths: catalog, levels: [], subjects: [{ id: 'physics', pathId: tahsili, name: 'الفيزياء', code: 'physics', sortOrder: 1 }],
  }));
  await page.route('**/api/v1/content/homepage-settings', route => json(route, {
    navigation: { items: [{ id: 'mock-exams', order: 1 }] },
  }));
  await page.route('**/api/v1/public/mock-exams', route => json(route, { mocks: [] }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/category/' + qudrat);
  const more = page.getByRole('button', { name: 'المزيد', exact: true });
  const drawer = page.getByRole('navigation', { name: 'قائمة التنقل الكاملة' });
  await more.click();
  const path = drawer.getByRole('link', { name: 'التحصيلي', exact: true });
  await expect(drawer.getByRole('link', { name: /التحصيلي/ }).first()).toHaveAttribute('href', '/category/' + tahsili);
  await path.click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(url => url.pathname === '/category/' + tahsili && !url.search);
  await expect(page.getByRole('heading', { name: 'التحصيلي', exact: true })).toBeVisible();
  await expect(page.getByText('الفيزياء', { exact: true }).last()).toBeVisible();
  await more.click();
  await drawer.getByRole('link', { name: /اختبارات محاكية التحصيلي/ }).click();
  await expect(page).toHaveURL(url => url.pathname === '/category/' + tahsili && url.search === '?tab=mock-exams');
  await expect(page.getByRole('heading', { name: 'الاختبارات المحاكية - التحصيلي' })).toBeVisible();
});
