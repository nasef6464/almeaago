import { expect, test, type Page } from '@playwright/test';

/**
 * RED destination acceptance for Legacy pages/Courses.tsx and
 * app/AppRouteTree.tsx at almeaacodax/main@bf7281fc9fe34165a070e3d2d58f65f91b4a3ef7.
 *
 * This deliberately does NOT assert the homepage CTA label/href (#201 owner),
 * edit the shared router (#158 owner), or replace the original "دوراتي" screen
 * with a generic /learning destination. It verifies the *destination* itself.
 *
 * Browser mocks are for role isolation only; they are NOT proof of
 * Go/PostgreSQL entitlement, enrollment or progress persistence.
 */
const learner = {
  id: 'courses-route-learner',
  email: 'learner@example.test',
  name: 'طالب تجريبي',
  status: 'active',
  role: 'student',
  roles: ['student'],
};

async function setRole(page: Page, signedIn: boolean) {
  await page.route('**/api/v1/auth/me', route =>
    route.fulfill({ json: { user: signedIn ? learner : null } }),
  );
  await page.route('**/api/v1/learning-progress/courses/summary', route => route.fulfill({json:{courses:[]}}));
  await page.route('**/api/v1/courses/public?*', route => route.fulfill({json:{items:[{
    id:'public-demo',title:'دورة عامة تجريبية',instructorName:'معلم تجريبي',thumbnailUrl:'',
  }]}}));
}

async function expectCoursesSurface(page: Page, student: boolean) {
  await expect(page).toHaveURL(/\/courses(?:[?#]|$)/);
  await expect(page.getByRole('heading', { name: student ? 'دوراتي' : 'الدورات المتاحة', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'البحث في الدورات' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'خيارات فلترة الدورات' })).toBeVisible();
  for (const label of ['الدورات الملتحق بها', 'الدورات النشطة', 'الدورات المكتملة']) {
    const tab = page.getByRole('button', { name: new RegExp(label) });
    if (student) await expect(tab).toBeVisible();
    else await expect(tab).toHaveCount(0);
  }
  if (student) await expect(page.getByText('متابعة تقدمك في الدورات المسجلة', { exact: true })).toBeVisible();
  else {
    await expect(page.getByRole('button', { name: 'كل الدورات (1)' })).toBeVisible();
    await expect(page.getByText('دورة عامة تجريبية', { exact: true })).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'الصفحة غير موجودة' })).toHaveCount(0);
}

for (const width of [390, 820, 1440]) {
  test(`guest can open original /courses destination at ${width}px RTL`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setRole(page, false);
    await page.goto('/courses');
    await page.screenshot({ path: `test-results/public-courses-guest-red-${width}.png`, animations: 'disabled' });
    await expectCoursesSurface(page, false);
  });

  test(`student sees original enrolled/active/completed tabs at ${width}px RTL`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setRole(page, true);
    await page.goto('/courses');
    await page.screenshot({ path: `test-results/public-courses-student-red-${width}.png`, animations: 'disabled' });
    await expectCoursesSurface(page, true);
    await page.getByRole('textbox', { name: 'البحث في الدورات' }).fill('رياضيات');
    await expect(page.getByRole('textbox', { name: 'البحث في الدورات' })).toHaveValue('رياضيات');
  });

  test(`/courses deep link survives reload at ${width}px RTL`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await setRole(page, true);
    await page.goto('/courses');
    await page.reload();
    await page.screenshot({ path: `test-results/public-courses-reload-red-${width}.png`, animations: 'disabled' });
    await expectCoursesSurface(page, true);
  });
}

test('student sees a clearly labeled public catalog when his summary fails', async ({page}) => {
  await setRole(page, true);
  await page.route('**/api/v1/learning-progress/courses/summary', route => route.fulfill({status:503,json:{message:'unavailable'}}));
  await page.goto('/courses');
  await expectCoursesSurface(page, false);
  await expect(page.getByText('تعذر تحميل سجل دوراتك الآن.', {exact:false})).toBeVisible();
});
