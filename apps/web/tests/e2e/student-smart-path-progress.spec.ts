import { expect, test, type Route } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

const firstPath = '018f0000-0000-7000-8000-000000000011';
const secondPath = '018f0000-0000-7000-8000-000000000012';
const firstSubject = '018f0000-0000-7000-8000-000000000021';
const secondSubject = '018f0000-0000-7000-8000-000000000022';

function json(route: Route, data: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', json: data });
}

function progress(pathId: string, subjectId: string, skillTitle: string) {
  return {
    pathId, subjectId, skillId: skillTitle, skillTitle, topicId: 'topic-1', topicTitle: 'الموضوع',
    mastery: 42, status: 'weak', attempts: 5, evidenceCount: 5,
    lastEvidenceAt: '2026-12-03T10:00:00Z',
  };
}

test('render measured progress independently and isolate pending or failed scopes', async ({ page }) => {
  test.setTimeout(90_000);
  await installBaselineMocks(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/auth/me', route => json(route, { user: { id: 'student', roles: ['student'], name: 'طالب' } }));
  await page.route('**/api/v1/taxonomy/bootstrap*', route => json(route, {
    paths: [
      { id: firstPath, name: 'القدرات', code: 'QDR', sortOrder: 1 },
      { id: secondPath, name: 'التحصيلي', code: 'THS', sortOrder: 2 },
    ],
    subjects: [
      { id: firstSubject, pathId: firstPath, name: 'الكمي', code: 'QNT', sortOrder: 1 },
      { id: secondSubject, pathId: firstPath, name: 'اللفظي', code: 'VER', sortOrder: 2 },
    ],
    levels: [],
  }));
  await page.route('**/api/v1/notifications/**', route => json(route, { items: [], unreadCount: 0 }));
  await page.route('**/api/v1/notifications/stream', route => route.fulfill({ status: 204 }));
  await page.route('**/api/v1/learning-progress/achievements', route => json(route, { summary: null }));
  await page.route('**/api/v1/mastery/goal-coverage?*', route => json(route, {}, 404));
  let readinessRequests = 0;
  await page.route('**/api/v1/mastery/readiness?*', route => {
    readinessRequests += 1;
    return json(route, {}, 503);
  });

  let failSecondSubject = true;
  let heldSecondPath = true;
  let receivedSecondPath = false;
  let releaseSecondPath: () => void = () => {};
  const delayed = new Promise<void>(resolve => { releaseSecondPath = resolve; });
  const reads: string[] = [];
  await page.route('**/api/v1/mastery/progress?*', async route => {
    const params = new URL(route.request().url()).searchParams;
    const path = params.get('pathId');
    const subject = params.get('subjectId');
    reads.push(`${path}:${subject || ''}`);
    if (path === secondPath) {
      if (heldSecondPath) {
        receivedSecondPath = true;
        await delayed;
        await json(route, { items: [progress(secondPath, secondSubject, 'مهارة قديمة من التحصيلي')] }).catch(() => {});
        return;
      }
      return json(route, { items: null });
    }
    if (subject === secondSubject) {
      if (failSecondSubject) return json(route, {}, 503);
      return json(route, { items: [progress(firstPath, secondSubject, 'مهارة اللفظي')] });
    }
    return json(route, { items: [progress(firstPath, firstSubject, 'مساحة المثلث')] });
  });

  await page.goto('/dashboard?tab=smart-path', { waitUntil: 'domcontentloaded' });
  const path = page.getByRole('combobox', { name: 'اختيار المسار' });
  const subject = page.getByRole('combobox', { name: 'اختيار المادة' });
  const triangle = page.getByRole('heading', { name: 'مساحة المثلث' });
  const verbal = page.getByRole('heading', { name: 'مهارة اللفظي' });
  await expect(triangle).toBeVisible();
  expect(readinessRequests).toBe(0);
  await expect(page.getByRole('link', { name: 'شرح التأسيس' })).toHaveAttribute('href', /content=lessons/);

  await subject.selectOption(secondSubject);
  await expect(triangle).toHaveCount(0);
  await expect(page.getByText('تعذر تحميل تقدم المهارات لهذا النطاق.')).toBeVisible();
  await expect(page.getByText('لا توجد أدلة قياس للمهارات في هذا النطاق.')).toHaveCount(0);
  failSecondSubject = false;
  await page.getByRole('button', { name: 'إعادة تحميل تقدم المهارات' }).click();
  await expect(verbal).toBeVisible();

  await path.selectOption(secondPath);
  await expect.poll(() => receivedSecondPath).toBe(true);
  await expect(verbal).toHaveCount(0);
  await expect(page.getByText('جارٍ تحميل تقدم المهارات…')).toBeVisible();
  await path.selectOption(firstPath);
  releaseSecondPath();
  await expect(triangle).toBeVisible();
  await expect(page.getByRole('heading', { name: 'مهارة قديمة من التحصيلي' })).toHaveCount(0);

  heldSecondPath = false;
  await path.selectOption(secondPath);
  await expect(page.getByText('لا توجد أدلة قياس للمهارات في هذا النطاق.')).toBeVisible();
  await expect(page.getByText('تعذر تحميل تقدم المهارات لهذا النطاق.')).toHaveCount(0);
  const readsBeforeClear = reads.length;
  await path.selectOption('');
  await expect(page.getByText('اختر مسارًا لعرض تقدم المهارات.')).toBeVisible();
  await expect(subject).toBeDisabled();
  expect(reads).toHaveLength(readsBeforeClear);
  expect(readinessRequests).toBe(0);
});
