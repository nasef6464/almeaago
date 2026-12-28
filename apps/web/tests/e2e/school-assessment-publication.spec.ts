import { expect, test } from '@playwright/test';

test('teacher publishes a school-owned draft to selected classes', async ({ page }) => {
  test.setTimeout(120_000);
  let published = false;
  let publishBody: unknown = null;
  let publishCsrf = '';

  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: { id: 'teacher-school-1', roles: ['teacher'], name: 'معلم' } } }));
  await page.route('**/api/v1/auth/csrf', route => route.fulfill({ json: { csrfToken: 'csrf-school-publish' } }));
  await page.route('**/api/v1/taxonomy/**', route => route.fulfill({
    json: {
      paths: [{ id: 'p1', code: 'QUD', name: 'قدرات' }],
      subjects: [{ id: 's1', pathId: 'p1', code: 'MATH', name: 'رياضيات' }],
      skills: [],
    },
  }));
  await page.route('**/api/v1/questions?*', route => route.fulfill({ json: { items: [], page: 1, limit: 50, hasMore: false } }));
  await page.route('**/api/v1/assessments?*', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('ownedByMe') === 'true') {
      return route.fulfill({
        json: {
          ownedByMe: true,
          items: [{
            id: 'school-draft-1',
            code: 'SCH-DRAFT-1',
            title: 'اختبار المدرسة التجريبي',
            pathId: 'p1',
            subjectId: 's1',
            kind: 'normal',
            workflowStatus: published ? 'approved' : 'draft',
            isPublished: published,
            schoolDraftSchoolId: 'school-a',
            revision: 3,
            currentVersion: 1,
          }],
          page: 1,
          limit: 20,
          hasMore: false,
        },
      });
    }
    return route.fulfill({ json: { items: [], page: 1, limit: 100, hasMore: false } });
  });
  await page.route('**/api/v1/assessments/school-draft-1/school-publication', route => {
    publishCsrf = route.request().headers()['x-csrf-token'] || '';
    publishBody = route.request().postDataJSON();
    expect(route.request().method()).toBe('POST');
    published = true;
    return route.fulfill({ json: { published: true } });
  });

  await page.goto('/tests/e2e/fixtures/school-publication.html');
  const ownedSection = page.locator('section[aria-labelledby="teacher-owned-assessments-title"]');
  await expect(ownedSection.getByText('اختبار المدرسة التجريبي')).toBeVisible();
  await ownedSection.getByRole('button', { name: 'نشر للفصول' }).click();
  await expect(page.getByRole('heading', { name: /نشر للفصول/ })).toBeVisible();
  await page.getByRole('checkbox', { name: 'الفصل الأول', exact: true }).check();
  await page.getByRole('button', { name: 'تأكيد النشر' }).click();

  await expect.poll(() => publishBody).toEqual({ expectedRevision: 3, classIds: ['class-a'] });
  expect(publishCsrf).toBe('csrf-school-publish');
  await expect(ownedSection.getByText('منشور للفصول')).toBeVisible();
  await expect(ownedSection.getByRole('button', { name: 'نشر للفصول' })).toHaveCount(0);
});
