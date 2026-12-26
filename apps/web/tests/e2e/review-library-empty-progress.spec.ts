import { expect, test, type Route } from '@playwright/test';

function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

const student = {
  id: 'empty-progress-student', email: 'student@example.invalid', name: 'طالب', status: 'active',
  avatarUrl: '', emailVerified: true, role: 'student', roles: ['student'],
};

// A learner with no mastery evidence yet: the API answers with a null list.
test('review library renders for a student with no skill progress instead of crashing', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => json(route, { user: student }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', route => json(route, {
    paths: [{ id: 'path-1', name: 'القدرات', code: 'QDR', sortOrder: 1 }],
    subjects: [{ id: 'subject-1', pathId: 'path-1', name: 'الكمي', code: 'QNT', sortOrder: 1 }],
  }));
  await page.route('**/api/v1/review/library?**', route => json(route, { items: [], page: 1, limit: 20, hasMore: false }));
  await page.route('**/api/v1/mastery/progress?**', route => json(route, { items: null, page: 1, limit: 8, hasMore: false }));
  await page.route('**/api/v1/mastery/next-action?**', route => json(route, { item: null }));
  await page.route('**/api/v1/mastery/readiness?**', route => json(route, { readiness: null }));
  await page.route('**/api/v1/mastery/goals?**', route => json(route, { items: null, page: 1, limit: 20, hasMore: false }));

  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/dashboard?pathId=path-1&subjectId=subject-1&tab=review&mode=saved', { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'أسئلتي للمراجعة' })).toBeVisible();
  await expect(page.getByText('حدث خطأ أثناء تحميل الصفحة')).toHaveCount(0);
  await expect(page.getByText('لم تحفظ أسئلة للمراجعة حتى الآن.')).toBeVisible();
  await expect(page.getByText('أدلة الإتقان الحالية')).toHaveCount(0);
});
