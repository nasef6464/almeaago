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
  await page.route('**/api/v1/content/public-announcement-ads', route => json(route, { announcementAds: [] }));
  await page.route('**/api/v1/study-plans?*', route => json(route, { items: [], hasMore: false }));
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
  await page.route('**/api/v1/mastery/readiness*', route => json(route, { readiness: null }));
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
  let finishRetry = () => {};
  const retryResponse = new Promise<void>(resolve => { finishRetry = resolve; });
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
    await retryResponse;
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
  const retry = page.getByRole('button', { name: 'إعادة تحميل تغطية الهدف' });
  await retry.click();
  try {
    await expect(retry).toBeDisabled();
    await expect(page.getByText('جارٍ تحميل التغطية…')).toBeVisible();
  } finally {
    finishRetry();
  }
  const card = page.getByRole('region', { name: label });
  await expect(card).toContainText('اكتملت تغطية مهارات الهدف');
  await expect(card).not.toContainText('جاهز');
  await expect(card).not.toContainText('الخطوة التالية');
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

test('explains missing skills once per reason and gives one next step for 3 of 10', async ({ page }) => {
  await setup(page);
  const reasons = ['STALE_EVIDENCE', 'INSUFFICIENT_EVIDENCE', 'NOT_MEASURED',
    'NOT_MEASURED', 'STALE_EVIDENCE', 'NOT_MEASURED', 'NOT_MEASURED'];
  await page.route('**/api/v1/mastery/goal-coverage?*', route => json(route, {
    ...goalCoverage, totalSkills: 10, coveredSkills: 3, coverage: 0.3,
    missingSkills: reasons.map((reason, i) => ({ subjectId: subject, skillId: skill.slice(0, -1) + i, reason })),
  }));
  await page.goto('/plan', { waitUntil: 'domcontentloaded' });
  const card = page.getByRole('region', { name: label });
  await expect(card.locator('bdi')).toHaveText(['٣', '١٠']);
  await expect(card.getByRole('listitem')).toHaveText([
    'لم تُقَس بعد (٤)', 'أدلة غير كافية (١)', 'أدلة قديمة (٢)',
  ]);
  await expect(card.getByText(/الخطوة التالية/)).toHaveCount(1);
  await expect(card).toContainText('نحتاج قياسًا');
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});

for (const [reason, advice] of [
  ['INSUFFICIENT_EVIDENCE', 'أجب عن أسئلة مختلفة'],
  ['STALE_EVIDENCE', 'أعد قياس المهارات'],
]) {
  test(`shows a single relevant next step for ${reason}`, async ({ page }) => {
    await setup(page);
    await page.route('**/api/v1/mastery/goal-coverage?*', route => json(route, {
      ...goalCoverage, missingSkills: [{ subjectId: subject, skillId: skill, reason }],
    }));
    await page.goto('/plan', { waitUntil: 'domcontentloaded' });
    const card = page.getByRole('region', { name: label });
    await expect(card.getByRole('listitem')).toHaveCount(1);
    await expect(card.locator('p').filter({ hasText: 'الخطوة التالية' })).toContainText(advice);
    await expect(card).not.toContainText('نحتاج قياسًا');
  });
}
test('smart path visibly separates unmeasured, insufficient, stale and observed support without inventing exam readiness',async({page})=>{
 await setup(page);
 const fresh = new Date().toISOString(),old = new Date(Date.now()-61*86_400_000).toISOString();
 let failed=true;
 await page.route('**/api/v1/mastery/progress*',route=>{
  const p=new URL(route.request().url()).searchParams;
  if(p.get('pathId')===otherPath)return failed?json(route,{},503):json(route,{items:[],page:1,limit:50,hasMore:false});
  const base={pathId:firstPath,subjectId:subject,mastery:5,status:'weak',attempts:3,evidenceCount:3,lastEvidenceAt:fresh,recommendedAction:''};
  return json(route,{items:[{...base,skillId:'low-sample',skillTitle:'دليل وحيد منخفض',evidenceCount:1},{...base,skillId:'low-measured',skillTitle:'ضعف مقاس'},{...base,skillId:'stale',skillTitle:'إتقان قديم',mastery:95,status:'mastered',evidenceCount:8,lastEvidenceAt:old},{...base,skillId:'none',skillTitle:'لا قياس',evidenceCount:0},{...base,skillId:'medium',skillTitle:'مستوى متوسط',mastery:65,status:'average',evidenceCount:4}],page:1,limit:50,hasMore:true});
 });
 await page.route('**/api/v1/mastery/goal-coverage?*',route=>json(route,{...goalCoverage,coverage:1,coveredSkills:1,missingSkills:[]}));
 await page.goto('/dashboard?tab=smart-path');
 await expect(page.getByRole('region',{name:'خطوة اليوم'})).toContainText('نحتاج قياسًا حديثًا أو أدلة إضافية');
 await expect(page.getByRole('link',{name:'راجع البطاقات المستحقة'})).toHaveAttribute('href',/tab=all$/);
 await expect(page.getByRole('region',{name:'مهارات تحتاج أدلة إضافية'})).toContainText('دليل وحيد منخفض');
 await expect(page.getByRole('region',{name:'مهارات تحتاج دعمًا'})).toContainText('ضعف مقاس');
 await expect(page.getByRole('region',{name:'مهارات تحتاج قياسًا حديثًا'})).toContainText('إتقان قديم');
 await expect(page.getByRole('region',{name:'مهارات غير مقاسة'})).toContainText('لا قياس');
 await expect(page.getByRole('region',{name:'مهارات قيد التطور'})).toContainText('مستوى متوسط');
 for(const name of ['مهارات تحتاج أدلة إضافية','مهارات تحتاج قياسًا حديثًا','مهارات غير مقاسة'])await expect(page.getByRole('region',{name})).not.toContainText('%');
 await expect(page.getByText(/أول 50 مهارة فقط/)).toBeVisible();
 await expect(page.getByText(/لا يمكن الحكم على جاهزية الاختبار من سجل المهارات وحده/)).toBeVisible();
 await expect(page.getByRole('region',{name:label})).toContainText('اكتملت تغطية مهارات الهدف');
 await expect(page.getByRole('region',{name:label})).not.toContainText('جاهز');
 await page.getByRole('combobox',{name:'اختيار المسار'}).selectOption(otherPath);
 await expect(page.getByText('ضعف مقاس')).toHaveCount(0);
 await expect(page.getByText('تعذر تحميل سجل المهارات.')).toBeVisible();failed=false;
 await page.getByRole('button',{name:'إعادة تحميل سجل المهارات'}).click();
 await expect(page.getByText(/عدم وجود قياس لا يعني ضعفًا/)).toBeVisible();
});
