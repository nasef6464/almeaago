import { expect, test, type Page, type Route } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

const firstPath = '018f0000-0000-7000-8000-000000000011';
const otherPath = '018f0000-0000-7000-8000-000000000012';
const subject = '018f0000-0000-7000-8000-000000000021';
const skill = '018f0000-0000-7000-8000-000000000031';
const student = { id: '018f0000-0000-7000-8000-000000000001', name: 'طالب', roles: ['student'] };
const goalCoverage = {
  goalId: '018f0000-0000-7000-8000-000000000041',
  goalVersion: 'v1', policyVersion: 'shadow-v1', dataRevision: 'a'.repeat(64),
  evaluatedAt: '2026-12-03T10:00:00Z', coverage: 0, coveredSkills: 0, totalSkills: 1,
  missingSkills: [{ subjectId: subject, skillId: skill, reason: 'NOT_MEASURED' }],
};
const label = 'تغطية مهارات الهدف';

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', json: body });
}

async function setup(page: Page) {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me', route => json(route, { user: student }));
  await page.route('**/api/v1/taxonomy/bootstrap*', route => json(route, {
    paths: [
      { id: firstPath, code: 'QDR', name: 'القدرات', sortOrder: 1 },
      { id: otherPath, code: 'THS', name: 'التحصيلي', sortOrder: 2 },
    ],
    subjects: [{ id: subject, pathId: firstPath, code: 'QNT', name: 'الكمي', sortOrder: 1 }],
    levels: [],
  }));
  await page.route('**/api/v1/mastery/progress*', route => json(route, { items: [] }));
  await page.route('**/api/v1/mastery/readiness*', route => json(route, {}));
  await page.route('**/api/v1/mastery/goal-participation*', route => json(route, {}, 404));
  await page.route('**/api/v1/mastery/goals*', route => json(route, { items: [] }));
  await page.route('**/api/v1/reports/overview*', route => json(route, {
    scope: { kind: 'student', canDetail: true, canExport: false },
    assessment: { resultCount: 0, attemptCount: 0, averageScore: 0, passed: 0, failed: 0, passRate: 0 },
    weakestSkills: [],
  }));
  await page.route('**/api/v1/reports/results*', route => json(route, { items: [], hasMore: false }));
  await page.route('**/api/v1/study-plans/**', route => json(route, { items: [], hasMore: false }));
  await page.route('**/api/v1/interventions/mine*', route => json(route, { items: [], hasMore: false }));
  await page.route('**/api/v1/notifications/**', route => json(route, { items: [], unreadCount: 0 }));
  await page.route('**/api/v1/notifications/stream', route => route.fulfill({ status: 204 }));
  await page.route('**/api/v1/learning-progress/achievements', route => json(route, { summary: null }));
  await page.route('**/api/v1/assessment-attempts/*/review', route => {
    const attemptId = new URL(route.request().url()).pathname.split('/').at(-2);
    const firstSkill = {
      pathId: firstPath, subjectId: subject, subjectName: 'الكمي', skillId: skill,
      skillName: 'مساحة المثلث', questionCount: 1, correctCount: 0, mastery: 0, status: 'weak',
    };
    return json(route, {
      detail: {
        result: { attemptId, score: 0, totalQuestions: 1, correctAnswers: 0, wrongAnswers: 1, unanswered: 0, passed: false, timeSpentSeconds: 10, finalizedAt: goalCoverage.evaluatedAt },
        assessmentId: 'assessment', assessmentVersion: 1, title: 'اختبار المهارة', attemptNumber: 1,
        allowQuestionReview: true, showAnswers: true, showExplanations: true, showResultsReport: attemptId !== 'hidden',
        skillAnalysis: {
          complete: attemptId !== 'incomplete',
          items: attemptId === 'multiple'
            ? [firstSkill, { ...firstSkill, pathId: otherPath, skillId: 'other-skill' }]
            : [firstSkill],
        },
        questions: [],
      },
    });
  });
}

for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
  test(`same path diagnostic is visible in student workflow at ${width}px RTL`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await setup(page);
    await page.setViewportSize({ width, height });
    const calls: string[] = [];
    await page.route('**/api/v1/mastery/goal-coverage?*', route => {
      const params = new URL(route.request().url()).searchParams;
      expect([...params.keys()]).toEqual(['pathId']);
      const path = params.get('pathId') || '';
      calls.push(path);
      return path === firstPath ? json(route, goalCoverage) : json(route, {}, 404);
    });

    for (const url of ['/dashboard?tab=smart-path', `/reports?pathId=${firstPath}`, '/plan', '/assessment-results/scoped']) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      const card = page.getByRole('region', { name: label });
      await expect(card).toBeVisible();
      await expect(card).toContainText('نحتاج قياسًا');
      await expect(card.locator('bdi')).toHaveText(['٠', '١']);
      await expect(card.getByText('جاهز', { exact: true })).toHaveCount(0);
      await expect.poll(() => card.evaluate(element => getComputedStyle(element).direction)).toBe('rtl');
      await card.screenshot({ path: testInfo.outputPath(`goal-coverage-${calls.length}-${width}.png`) });
    }
    expect(new Set(calls)).toEqual(new Set([firstPath]));
  });
}

test('changing scope hides prior data and unavailable path and permits retry after error', async ({ page }) => {
  await setup(page);
  let firstRequests = 0;
  let phase: 'slow' | 'error' | 'ok' = 'slow';
  let releaseFirst: () => void = () => {};
  const delayed = new Promise<void>(resolve => { releaseFirst = resolve; });
  await page.route('**/api/v1/mastery/goal-coverage?*', async route => {
    const path = new URL(route.request().url()).searchParams.get('pathId');
    if (path === otherPath) return json(route, {}, 404);
    firstRequests += 1;
    if (phase === 'slow') {
      await delayed;
      await json(route, goalCoverage).catch(() => {});
      return;
    }
    if (phase === 'error') return json(route, {}, 500);
    return json(route, { ...goalCoverage, coverage: 1, coveredSkills: 1, missingSkills: [] });
  });

  await page.goto('/dashboard?tab=smart-path', { waitUntil: 'domcontentloaded' });
  const select = page.getByRole('combobox', { name: 'اختيار المسار' });
  await expect.poll(() => firstRequests).toBeGreaterThan(0);
  const unavailable = page.waitForResponse(response => new URL(response.url()).searchParams.get('pathId') === otherPath && response.url().includes('/goal-coverage'));
  await select.selectOption(otherPath);
  expect((await unavailable).status()).toBe(404);
  releaseFirst();
  await expect(page.getByRole('region', { name: label })).toHaveCount(0);
  phase = 'error';
  await select.selectOption(firstPath);
  await expect(page.getByText('تعذر تحميل تغطية مهارات الهدف.')).toBeVisible();
  phase = 'ok';
  await page.getByRole('button', { name: 'إعادة تحميل تغطية الهدف' }).click();
  const card = page.getByRole('region', { name: label });
  await expect(card).toContainText('اكتملت تغطية مهارات الهدف');
  await expect(card).not.toContainText('جاهز');
});

test('does not request a goal for an unscoped or undisclosed result', async ({ page }) => {
  test.setTimeout(90_000);
  await setup(page);
  let calls = 0;
  await page.route('**/api/v1/mastery/goal-coverage?*', route => {
    calls += 1;
    return json(route, goalCoverage);
  });
  for (const attempt of ['multiple', 'incomplete', 'hidden']) {
    await page.goto(`/assessment-results/${attempt}`);
    await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: label })).toHaveCount(0);
  }
  await page.goto('/reports', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'تقارير الأداء', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: label })).toHaveCount(0);
  expect(calls).toBe(0);
});

test('Smart Path records explicit participation and allows withdrawal after acceptance closes', async ({page}) => {
  await setup(page);
  await page.setViewportSize({width:390,height:844});
  let accepting = true;
  let joined = false;
  let writes = 0;
  const noticeVersion = 'independent-goal-pilot-v1';
  const revision = '018f0000-0000-7000-8000-000000000049';
  await page.route('**/api/v1/mastery/goal-coverage?*', route => accepting ? json(route, goalCoverage) : json(route, {}, 404));
  await page.route('**/api/v1/mastery/goal-participation*', route => {
    const request = route.request();
    if (request.method() === 'GET') {
      return json(route, {
        revision, accepting, noticeVersion: accepting ? noticeVersion : undefined,
        items: joined ? [{goalId: goalCoverage.goalId, goalVersion: 'v1', pathId: firstPath,
          pathName: 'القدرات', noticeVersion, enrolledAt: goalCoverage.evaluatedAt}] : [],
        hasMore: false,
      });
    }
    writes++;
    expect(request.headers()['x-csrf-token']).toBe('baseline-csrf-token');
    expect(request.headers()['if-match']).toBe('"'+revision+'"');
    if (request.method() === 'PUT') {
      expect(request.postDataJSON()).toEqual({goalId:goalCoverage.goalId, goalVersion:'v1', pathId:firstPath, noticeVersion});
      joined = true;
    } else {
      expect(request.method()).toBe('DELETE');
      const params = new URL(request.url()).searchParams;
      expect(Object.fromEntries(params)).toEqual({goalId:goalCoverage.goalId,version:'v1'});
      joined = false;
    }
    return route.fulfill({status:204});
  });
  await page.goto('/dashboard?tab=smart-path', {waitUntil:'domcontentloaded'});
  const join = page.getByRole('button', {name:'أشارك في قياس هذا الهدف'});
  await expect(join).toBeVisible();
  expect(writes).toBe(0);
  await join.click();
  const participation = page.getByRole('region', {name:'مشاركاتي في قياس الأهداف'});
  await expect(participation).toContainText('القدرات');
  await expect(join).toHaveCount(0);
  accepting = false;
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.getByRole('region',{name:label})).toHaveCount(0);
  await participation.getByRole('button',{name:'سحب المشاركة في القدرات الإصدار v1'}).click();
  await expect(page.getByText('تم سحب مشاركتك في قياس الهدف.')).toBeVisible();
  await expect(participation).toHaveCount(0);
  expect(writes).toBe(2);
});
