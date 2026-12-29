import { expect, test, type Page, type Route } from '@playwright/test';

const student = { id: 'student-1', email: 'student@example.com', name: 'طالب', status: 'active', avatarUrl: '', emailVerified: true, role: 'student', roles: ['student'] };
const result = (attemptId: string) => ({
  attemptId, assessmentId: 'assessment-1', assessmentVersion: 1, title: attemptId,
  attemptNumber: 1, score: 50, totalQuestions: 1, correctAnswers: 0,
  wrongAnswers: 1, unanswered: 0, passed: false, timeSpentSeconds: 30,
  finalizedAt: '2026-10-29T10:00:00Z', showResultsReport: true, allowQuestionReview: true,
});
const question = {
  questionId: 'shared-question', questionVersion: 1, sectionId: '', sortOrder: 0,
  points: 1, type: 'mcq', text: 'سؤال مشترك بين محاولتين',
  imageAssetId: '', imageAlt: '', optionsEmbeddedInImage: false,
  videoUrl: '', difficulty: 'easy',
  options: [{ index: 0, text: 'أ', assetId: '' }, { index: 1, text: 'ب', assetId: '' }],
  selectedOptionIndex: 0, answered: true, correct: false, markedForReview: false,
  timeSpentSeconds: 30,
};
function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
async function setup(page: Page, policy = { report: true, review: true, canSave: true }) {
  const state = { saved: false };
  await page.route('**/api/v1/auth/me', route => json(route, { user: student }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/assessment-attempts/results?**', route => json(route, {
    items: ['attempt-1', 'attempt-2'].map(id => ({ ...result(id), showResultsReport: policy.report, allowQuestionReview: policy.review })), page: 1, limit: 20, hasMore: false,
  }));
  await page.route('**/api/v1/assessment-attempts/attempt-*/review', route => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2) || '';
    return json(route, { detail: {
      result: result(id), assessmentId: 'assessment-1', assessmentVersion: 1,
      title: id, attemptNumber: 1, allowQuestionReview: policy.review, showAnswers: false,
      showExplanations: false, showResultsReport: policy.report, questions: policy.review ? [{ ...question, savedForReview: state.saved, canSaveForReview: policy.canSave }] : [],
    } });
  });
  return state;
}

test('failed save preserves the review and supports retry and reload', async ({ page }) => {
  const state = await setup(page);
  let writes = 0;
  await page.route('**/api/v1/review/questions/shared-question/saved', route => {
    writes += 1;
    if (writes > 1) state.saved = true;
    return json(route, writes === 1 ? { message: 'تعذر الحفظ مؤقتًا' } : { success: true }, writes === 1 ? 503 : 200);
  });
  await page.goto('/assessment-results/attempt-1');
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.getByText(question.text)).toBeVisible();
  await page.getByRole('button', { name: 'حفظ للمراجعة' }).click();
  await expect(page.getByText('تعذر الحفظ مؤقتًا')).toBeVisible();
  await expect(page.getByText(question.text)).toBeVisible();
  await expect(page.getByRole('button', { name: 'حفظ للمراجعة' })).toBeEnabled();
  await page.getByRole('button', { name: 'حفظ للمراجعة' }).click();
  await expect(page.getByRole('button', { name: 'تم الحفظ' })).toBeDisabled();
  expect(writes).toBe(2);
  await page.reload();
  await expect(page.getByText(question.text)).toBeVisible();
  await expect(page.getByRole("button", { name: "تم الحفظ" })).toBeDisabled();
});

test('saved question remains globally saved across two attempts for the same learner', async ({ page }) => {
  const state = await setup(page);
  await page.route('**/api/v1/review/questions/shared-question/saved', route => { state.saved = true; return json(route, { success: true }); });
  await page.goto('/assessment-results');
  await page.getByRole('link', { name: 'عرض النتيجة' }).first().click();
  await expect(page.getByRole('heading', { name: 'attempt-1' })).toBeVisible();
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await page.getByRole('button', { name: /^بدون إجابة/ }).click();
  await expect(page.getByText(question.text)).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'حفظ للمراجعة' })).toHaveCount(0);
  await page.getByRole('button', { name: /^الكل/ }).click();
  await page.getByRole('button', { name: 'حفظ للمراجعة' }).click();
  await expect(page.getByRole('button', { name: 'تم الحفظ' })).toBeDisabled();
  await page.getByRole('button', { name: 'العودة للملخص', exact: true }).click();
  await page.getByRole('button', { name: 'المحاولات السابقة' }).click();
  await expect(page.getByRole('heading', { name: 'محاولاتك السابقة' })).toBeVisible();
  // Titles can change between attempts of the same assessment. The history
  // groups by assessment ID, so expand the shared group and choose the exact attempt.
  await expect(page.getByText('2 محاولة في 1 اختبار')).toBeVisible();
  const group = page.getByRole('button', { name: /attempt-1/ });
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(page.getByRole('link', { name: 'تحليل', exact: true })).toHaveCount(2);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/assessment-previous-attempts-${width}.png`, fullPage: true });
  }
  await page.getByRole('link', { name: 'تحليل', exact: true })
    .and(page.locator('a[href="/assessment-results/attempt-2"]')).click();
  await expect(page.getByRole('heading', { name: 'attempt-2' })).toBeVisible();
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.getByText(question.text)).toBeVisible();
  await expect(page.getByRole('button', { name: 'تم الحفظ' })).toBeDisabled();
});

for (const width of [390, 820, 1440]) {
  test(`review save failure retains RTL content at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.route('**/api/v1/review/questions/shared-question/saved', route => json(route, { message: 'تعذر الحفظ مؤقتًا' }, 503));
    await page.goto('/assessment-results/attempt-1');
    await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
    await page.getByRole('button', { name: 'حفظ للمراجعة' }).click();
    await expect(page.getByText(question.text)).toBeVisible();
    await expect(page.getByText('تعذر الحفظ مؤقتًا')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/student-results-save-failure-${width}.png`, fullPage: true });
  });
}

test('late failed save from a previous result cannot replace the next result', async ({ page }) => {
  await setup(page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/review/questions/shared-question/saved', async route => {
    await gate;
    await json(route, { message: 'خطأ الحفظ للمحاولة السابقة' }, 503).catch(() => {});
  });
  await page.goto('/assessment-results');
  await page.getByRole('link', { name: 'عرض النتيجة' }).first().click();
  await expect(page.getByRole('heading', { name: 'attempt-1' })).toBeVisible();
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  const requested = page.waitForRequest('**/api/v1/review/questions/shared-question/saved');
  await page.getByRole('button', { name: 'حفظ للمراجعة' }).click();
  await requested;
  await page.getByRole('button', { name: 'العودة للملخص', exact: true }).click();
  await page.getByRole('button', { name: 'المحاولات السابقة' }).click();
  await expect(page.getByText('2 محاولة في 1 اختبار')).toBeVisible();
  await page.getByRole('button', { name: /attempt-1/ }).click();
  await page.getByRole('link', { name: 'تحليل', exact: true })
    .and(page.locator('a[href="/assessment-results/attempt-2"]')).click();
  await expect(page.getByRole('heading', { name: 'attempt-2' })).toBeVisible();
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  release();
  await expect(page.getByText('خطأ الحفظ للمحاولة السابقة')).toHaveCount(0);
  await expect(page.getByText(question.text)).toBeVisible();
});

test('hidden report review exits rather than revealing summary', async ({page}) => {
  await setup(page,{report:false,review:true,canSave:true});
  await page.goto('/assessment-results/attempt-1?view=review');
  await expect(page.getByText('تقرير الدرجات التفصيلي غير معروض',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'إنهاء المراجعة',exact:true}).click();
  await expect(page).toHaveURL(/\/assessment-results$/);
});
test('history honors no-review policy', async ({page}) => {
  await setup(page,{report:true,review:false,canSave:false});
  await page.goto('/assessment-results/attempt-1?view=history');
  await page.getByRole('button',{name:/attempt-1/}).click();
  await expect(page.getByRole('link',{name:'تحليل',exact:true})).toHaveCount(2);
  await expect(page.getByRole('link',{name:'مراجعة',exact:true})).toHaveCount(0);
});
test('missing historical card is explicitly unavailable and cannot send a write',async({page})=>{
  await setup(page,{report:true,review:true,canSave:false});
  let writes=0;
  await page.route('**/api/v1/review/questions/shared-question/saved',route=>{writes++;return json(route,{message:'Not found'},404)});
  await page.goto('/assessment-results/attempt-1?view=review');
  await expect(page.getByRole('button',{name:'الحفظ غير متاح لهذا السؤال'})).toBeDisabled();
  expect(writes).toBe(0);
});

test('previous attempts compare raw scores within the latest version only', async ({page}) => {
  await setup(page);
  await page.route('**/api/v1/assessment-attempts/results?**', route => json(route, {
    items: [
      {...result('attempt-1'), assessmentKind: 'normal', score: 70},
      {...result('different-version'), assessmentKind: 'normal', assessmentVersion: 2, score: 100},
      {...result('attempt-2'), assessmentKind: 'normal', score: 50},
      {...result('hidden'), assessmentKind: 'normal', score: 0, showResultsReport: false},
    ], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/assessment-results/attempt-1');
  await page.getByRole('button', {name: 'المحاولات السابقة'}).click();
  const group = page.getByRole('button', {name: /attempt-1/});
  await expect(group).toContainText('+20 نقطة مئوية');
  await expect(group).toContainText('أعلى معروض بالإصدار نفسه: 70%');
  await group.click();
  await expect(page.getByText(/قد تتأثر الدرجة بتكرار الأسئلة/)).toBeVisible();
  await expect(page.getByText('الإصدار 2', {exact: true})).toBeVisible();
});
