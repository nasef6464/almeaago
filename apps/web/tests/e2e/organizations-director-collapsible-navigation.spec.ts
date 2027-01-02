import { expect, test, type Page, type Route } from '@playwright/test';

// Legacy reference: components/DashboardSectionNav.tsx with collapsible=true,
// dashboards/school-director/directorNavigation.ts. This tests presentation
// parity only; HTTP responses here are deliberately mocked.
const director = {
  id: 'director-nav', email: 'director@example.com', name: 'مدير المدرسة',
  status: 'active', avatarUrl: '', emailVerified: true,
  role: 'school_admin', roles: ['school_admin'],
};
function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}
async function fixture(page: Page, printing = false, overviewId = 'school-nav') {
  await page.route('**/api/v1/auth/me', route => json(route, { user: director }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf-nav' }));
  await page.route('**/api/v1/schools/context', route => json(route, { contexts: [{
    schoolId: 'school-nav', schoolName: printing ? printName : 'مدرسة التجربة', role: 'school_admin',
    permissions: printing ? ['SCHOOL_OVERVIEW_VIEW','SCHOOL_REPORTS_EXPORT'] : ['SCHOOL_OVERVIEW_VIEW', 'SCHOOL_STUDENTS_VIEW', 'SCHOOL_CLASSES_MANAGE'],
    modules: printing ? ['SCHOOL_CORE','EXECUTIVE_ANALYTICS'] : ['SCHOOL_CORE'], source: 'membership',
  }] }));
  await page.route('**/api/v1/schools/school-nav/classes*', route => json(route, {
    classes: [{ id: 'class-nav', schoolId: 'school-nav', code: '1', name: 'الأول', status: 'active' }],
    pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
  }));
  await page.route('**/api/school-access/director/schools/school-nav/students*', route => json(route, {
    students: [], total: 0,
  }));
  await page.route('**/api/school-access/director/schools/school-nav/overview', route => json(route, {
    school: { schoolId: overviewId, schoolName: printing ? printName : 'مدرسة التجربة' },
    metrics: { students: printing ? 823 : 0, classes: 1, teachers: 0, supervisors: 0, schoolAssessments: 0, completedSmartClasses: 0 },
    classes: [{ classId: 'class-nav', className: 'الأول' }],
  }));
}

for (const width of [390, 820, 1440]) {
  test(`school director nav follows Legacy single-expanded-group behavior at ${width}px RTL`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto('/school-director-dashboard');
    const nav = page.getByRole('navigation', { name: 'أقسام لوحة مدير المدرسة' });
    const home = nav.locator('details').filter({ has: page.locator('summary', { hasText: 'البداية' }) });
    const management = nav.locator('details').filter({ has: page.locator('summary', { hasText: 'إدارة المدرسة' }) });
    await expect(nav).toHaveAttribute('dir', 'rtl');
    await expect(home).toHaveAttribute('open', '');
    await expect(management).not.toHaveAttribute('open', '');
    await expect(nav.getByRole('button', { name: 'الطلاب', exact: true })).toBeHidden();

    await management.locator('summary').click();
    await expect(management).toHaveAttribute('open', '');
    await expect(home).not.toHaveAttribute('open', '');
    await nav.getByRole('button', { name: 'الطلاب', exact: true }).click();
    await expect(nav.getByRole('button', { name: 'الطلاب', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(management).toHaveAttribute('open', '');

    await management.locator('summary').click();
    await expect(management).not.toHaveAttribute('open', '');
    await home.locator('summary').click();
    await nav.getByRole('button', { name: 'الملخص العام', exact: true }).click();
    await expect(home).toHaveAttribute('open', '');
    await expect(management).not.toHaveAttribute('open', '');
    await expect(nav.getByRole('button', { name: 'المعلمون والتكليفات' })).toHaveCount(0);
    await page.screenshot({ path: `test-results/school-director-nav-${width}-rtl.png`, fullPage: true });
  });
}

const printName = 'مدرسة التجربة ' + 'W'.repeat(280) + 'END';
async function openReports(page: Page, overviewId = 'school-nav') {
  await fixture(page, true, overviewId);
  await page.goto('/school-director-dashboard');
  const nav = page.getByRole('navigation', { name: 'أقسام لوحة مدير المدرسة' });
  await nav.locator('summary').filter({ hasText: 'الذكاء الأكاديمي' }).click();
  await nav.getByRole('button', { name: 'التقارير والتصدير التنفيذي' }).click();
}
for (const width of [390, 1440]) {
  test(`director prints isolated summary only at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openReports(page);
    const headerName = page.locator('header h2');
    await expect(headerName).toContainText(printName);
    expect(await headerName.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const schoolSelect = page.getByLabel('المدرسة', { exact: true });
    const selectBox = await schoolSelect.boundingBox();
    expect(selectBox).not.toBeNull();
    expect(selectBox!.x).toBeGreaterThanOrEqual(0);
    expect(selectBox!.x + selectBox!.width).toBeLessThanOrEqual(width + 1);
    await expect(page.getByRole('button', { name: /تصدير كشف/ })).toBeDisabled();
    await page.evaluate(() => { window.print = () => { document.title = 'printed'; }; });
    await page.getByRole('button', { name: /طباعة الملخص/ }).click();
    await expect(page).toHaveTitle('printed');
    await page.emulateMedia({ media: 'print' });
    const sheet = page.locator('body > #director-executive-print');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(printName);
    await expect(sheet).toContainText('823');
    await expect(page.locator('body > :visible')).toHaveCount(1);
    await expect(sheet.locator('button')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.pdf({path:test.info().outputPath('director.pdf'),preferCSSPageSize:true});
  });
}

test('director cannot print mismatched overview', async ({page}) => {
  await openReports(page, 'another-school');
  await expect(page.getByRole('button', {name:/طباعة الملخص/})).toBeDisabled();
  // The unified sheet stays mounted so a browser print shortcut shows an
  // honest unavailable state; it must never carry the other school's metrics.
  const sheet = page.locator('#director-executive-print');
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toContainText('لا تتوفر مؤشرات الملخص');
  await expect(sheet).not.toContainText('823');
  await expect(sheet.locator('button')).toHaveCount(0);
  await expect(page.locator('#director-executive-report')).not.toContainText('823');
  await page.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  await expect(page.locator('body > :visible')).toHaveCount(1);
});
