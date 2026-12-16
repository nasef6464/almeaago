import { expect, test, type Route } from '@playwright/test';

function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

test('interactive answers restore authored server progress and sync a new answer under the student account', async ({ page }) => {
  let stored = ['q1', 'retired'];
  let posted: unknown = null;
  let postCsrf = '';
  let gets = 0;
  await page.route('**/api/v1/learning-spaces/courses/course-1/lessons/lesson-1/interactive-answers', route => {
    if (route.request().method() === 'POST') {
      posted = route.request().postDataJSON();
      postCsrf = route.request().headers()['x-csrf-token'] || '';
      const body = posted as { accountId: string; questionIds: string[] };
      expect(body.accountId).toBe('student-1');
      stored = Array.from(new Set([...stored, ...body.questionIds]));
      return json(route, { accountId: 'student-1' });
    }
    gets += 1;
    return json(route, { accountId: 'student-1', answeredQuestionIds: stored });
  });

  await page.addInitScript(() => {
    localStorage.setItem(
      'almeaa_answered_v2:' + JSON.stringify(['student-1', 'course-1', 'lesson-1']),
      JSON.stringify(['retired-local']),
    );
  });
  await page.goto('/tests/e2e/fixtures/interactive-answers-sync.html');
  await expect(page.getByTestId('loading')).toHaveText('false');
  await expect(page.getByTestId('answered')).toHaveText('q1');
  await expect(page.getByTestId('local-only')).toHaveText('false');
  expect(gets).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'تسجيل سؤال 2' }).click();
  await expect.poll(() => posted).toEqual({ accountId: 'student-1', questionIds: ['q2'] });
  expect(postCsrf).toBe('csrf-interactive');
  await expect(page.getByTestId('answered')).toContainText('q2');
  await expect(page.getByTestId('local-only')).toHaveText('false');
  expect(gets).toBeGreaterThan(1);
});
