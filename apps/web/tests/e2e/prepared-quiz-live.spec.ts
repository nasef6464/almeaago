import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { reviewVideoFixture } from './fixtures/review-video';

test('تصنيف السؤال المنشور يتحدث للمحاولة الجديدة ويبقى ثابتًا للمحاولة الجارية', async ({ page, browser, baseURL }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_VERSION_TEST !== '1', 'requires a dedicated isolated database run');
  test.setTimeout(180_000);
  const questionId = '00000000-0000-0000-0000-000000000005';
  const originalSkillId = '00000000-0000-0000-0000-000000000021';
  const updatedSkillId = '00000000-0000-0000-0000-000000000097';
  const pathId = '00000000-0000-4000-8000-000000000003';
  const subjectId = '00000000-0000-4000-8000-000000000004';
  const assessmentId = process.env.PREPARED_ASSESSMENT_ID!;
  const login = async (email: string) => {
    const response = await page.request.post('/api/v1/auth/login', {
      data: { email, password: process.env.PREPARED_PASSWORD },
    });
    expect(response.status()).toBe(200);
  };
  const csrfHeaders = async () => {
    const response = await page.request.get('/api/v1/auth/csrf');
    expect(response.status()).toBe(200);
    return { 'X-CSRF-Token': (await response.json()).csrfToken as string };
  };

  // The Go fixture publishes the test with question version 1 before the
  // author changes the current question's skill and correct answer in v2.
  await login(process.env.PREPARED_ADMIN_EMAIL!);
  const updatedQuestion = await page.request.post(`/api/v1/questions/${questionId}/versions`, {
    headers: await csrfHeaders(),
    data: {
      expectedCurrentVersion: 1,
      version: {
        pathId,
        subjectId,
        type: 'mcq',
        text: 'السؤال المحدّث في بنك الأسئلة',
        correctOptionIndex: 1,
        options: [{ text: 'نعم' }, { text: 'لا' }],
        skillLinks: [{ skillId: updatedSkillId, relationType: 'main' }],
      },
    },
  });
  expect(updatedQuestion.status(), await updatedQuestion.text()).toBe(200);
  expect((await updatedQuestion.json()).question).toMatchObject({
    currentVersion: 2,
    workflowStatus: 'pending_review',
    skillLinks: [{ skillId: updatedSkillId, relationType: 'main' }],
  });

  await login(process.env.PREPARED_OWNER_EMAIL!);
  const started = page.waitForResponse(response =>
    response.url().endsWith(`/assessments/${assessmentId}/attempts`) && response.request().method() === 'POST');
  await page.goto(`/assessments/${assessmentId}/start`);
  const { attempt } = await (await started).json();
  const attemptPath = `/api/v1/assessment-attempts/${attempt.id}`;
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  const adminContext = await browser.newContext({ baseURL });
  try {
    const admin = adminContext.request;
    const signIn = await admin.post('/api/v1/auth/login', {
      data: { email: process.env.PREPARED_ADMIN_EMAIL, password: process.env.PREPARED_PASSWORD },
    });
    expect(signIn.status(), await signIn.text()).toBe(200);
    const csrf = await admin.get('/api/v1/auth/csrf');
    expect(csrf.status()).toBe(200);
    const approved = await admin.patch(`/api/v1/questions/${questionId}/workflow`, {
      headers: { 'X-CSRF-Token': (await csrf.json()).csrfToken },
      data: { expectedCurrentVersion: 2, status: 'approved', reviewerNotes: 'اعتماد النسخة الجديدة بعد بدء الطالب' },
    });
    expect(approved.status(), await approved.text()).toBe(200);
  } finally {
    await adminContext.close();
  }
  await page.reload();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /نعم$/ }).click();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  const submitted = page.waitForResponse(response =>
    response.url().endsWith(`${attemptPath}/submit`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  const first = await submitted;
  expect(first.status(), await first.text()).toBe(200);
  expect((await first.json()).result.score).toBe(100);
  await expect(page.getByText('درجتك', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();

  const replay = await page.request.post(`${attemptPath}/submit`, {
    headers: await csrfHeaders(),
    data: first.request().postDataJSON(),
  });
  expect(replay.status(), await replay.text()).toBe(200);
  expect(await replay.json()).toEqual(await first.json());
  const review = await page.request.get(`${attemptPath}/review`);
  expect(review.status(), await review.text()).toBe(200);
  expect((await review.json()).detail.skillAnalysis).toEqual({
    complete: true,
    items: [expect.objectContaining({ skillId: originalSkillId, questionCount: 1, correctCount: 1 })],
  });
  const progress = await page.request.get(`/api/v1/mastery/progress?pathId=${pathId}&subjectId=${subjectId}`);
  expect(progress.status(), await progress.text()).toBe(200);
  expect((await progress.json()).items).toEqual([
    expect.objectContaining({ skillId: originalSkillId, evidenceCount: 1 }),
  ]);

  const goals = await page.request.get('/api/v1/mastery/goals', {
    params: { pathId, subjectId, status: 'active' },
  });
  expect(goals.status()).toBe(200);
  expect((await goals.json()).items).toEqual([]);
  // A frontend deployed ahead of the API still has to read the old empty-list shape.
  let servedLegacyGoals = false;
  await page.route('**/api/v1/mastery/goals?*', async route => {
    await route.fulfill({ json: { items: null, page: 1, limit: 20, hasMore: false } });
    servedLegacyGoals = true;
  });

  let releaseSession = () => {};
  const sessionCheck = new Promise<void>(resolve => { releaseSession = resolve; });
  await page.route('**/api/v1/auth/me', async route => {
    await sessionCheck;
    await route.continue();
  });
  try {
    await page.goto('/reports?' + new URLSearchParams({ pathId, subjectId }), { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('جاري التحقق من الحساب...', { exact: true })).toBeVisible();
  } finally {
    releaseSession();
  }
  await expect.poll(() => servedLegacyGoals).toBe(true);
  const attemptLink = page.locator(`article a[href="/assessment-results/${attempt.id}"]`);
  await expect(attemptLink).toHaveCount(1);
  await attemptLink.click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'تفاصيل أكثر' }).click();
  const analysis = page.getByRole('dialog', { name: 'تحليل المهارات' });
  await expect(analysis.getByText('مهارة فرعية تجريبية', { exact: true })).toBeVisible();
  await expect(analysis.getByText('مهارة التصنيف الجديد', { exact: true })).toHaveCount(0);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/assessment-version-taxonomy-${width}.png`, fullPage: true });
  }
  await page.keyboard.press('Escape');
  await expect(analysis).toBeHidden();
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/assessment-old-attempt-question-version.png', fullPage: true });

  const newLearner = await browser.newContext({ baseURL, viewport: { width: 390, height: 915 }, isMobile: true, hasTouch: true });
  try {
    const secondPage = await newLearner.newPage();
    const signIn = await secondPage.request.post('/api/v1/auth/login', {
      data: { email: process.env.PREPARED_OTHER_EMAIL, password: process.env.PREPARED_PASSWORD },
    });
    expect(signIn.status(), await signIn.text()).toBe(200);
    const startedNew = secondPage.waitForResponse(response =>
      response.url().endsWith(`/assessments/${assessmentId}/attempts`) && response.request().method() === 'POST');
    await secondPage.goto(`/assessments/${assessmentId}/start`);
    const newResponse = await startedNew;
    expect(newResponse.status(), await newResponse.text()).toBe(201);
    const { attempt: newAttempt } = await newResponse.json();
    expect(newAttempt.id).not.toBe(attempt.id);
    expect(newAttempt.assessmentVersion).toBe(attempt.assessmentVersion);
    expect(newAttempt.questions).toMatchObject([{ id: questionId, version: 2 }]);
    await expect(secondPage.getByText('السؤال المحدّث في بنك الأسئلة', { exact: true })).toBeVisible();
    await expect(secondPage.getByText('سؤال تجريبي', { exact: true })).toHaveCount(0);
    await secondPage.screenshot({ path: 'test-results/assessment-new-attempt-question-version.png', fullPage: true });
    expect([403, 404]).toContain((await secondPage.request.get(`${attemptPath}/review`)).status());
  } finally {
    await newLearner.close();
  }
});

test('رحلة الاختبار الجاهز بين الإدارة والطالب بقاعدة محلية', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1', 'requires isolated Go and PostgreSQL');
  test.setTimeout(600_000);
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  let id = process.env.PREPARED_ASSESSMENT_ID!;
  const password = process.env.PREPARED_PASSWORD!;
  const login = async (email: string) => {
    const response = await page.request.post('/api/v1/auth/login', { data: { email, password } });
    expect(response.status()).toBe(200);
  };
  const csrf = async () => {
    const response = await page.request.get('/api/v1/auth/csrf');
    expect(response.status()).toBe(200);
    return (await response.json()).csrfToken as string;
  };

  await login(process.env.PREPARED_ADMIN_EMAIL!);
  await page.goto('/tests/e2e/fixtures/assessment-save-workflow.html?live=1', { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('مثال: EXAM-TAH-PHYS-01 أو MOCK-QUD-01').fill('LIVE-EDITOR');
  await page.getByPlaceholder('مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1').fill('اختبار تجريبي جاهز');
  await page.getByRole('navigation', { name: 'أقسام منشئ الاختبارات' }).getByRole('button', { name: 'الأسئلة', exact: true }).click();
  await page.getByRole('button', { name: 'إضافة السؤال LIVE-Q' }).click();
  await page.getByRole('navigation', { name: 'أقسام منشئ الاختبارات' }).getByRole('button', { name: 'الإعدادات', exact: true }).click();
  await page.locator('label').filter({ hasText: 'الحد الأقصى للمحاولات' }).locator('..').locator('input').fill('10');
  const published = page.waitForResponse(response => response.url().includes('/publication') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'حفظ ونشر الاختبار الآن' }).click();
  const publication = await published;
  expect(publication.status()).toBe(200);
  id = (await publication.json()).assessment.id;
  await expect(page.getByText('تم التسليم للقائمة')).toBeVisible();
  await page.goto(`/tests/e2e/fixtures/prepared-admin-live.html?assessmentId=${id}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('الجمهور').selectOption('targeted');
  await page.getByPlaceholder('ابحث باسم الطالب أو بريده').fill('prepared-owner');
  await page.getByRole('button', { name: 'بحث', exact: true }).click();
  await page.getByLabel(/prepared-owner@example.invalid/).check();
  await page.getByRole('button', { name: 'حفظ الإعدادات' }).click();
  await expect(page.getByText('حُفظت إعدادات الاختبار الجاهز.')).toBeVisible();
  await page.getByRole('button', { name: 'إتاحة الاختبار' }).click();
  await expect(page.getByText('الحالة: متاح')).toBeVisible();

  await login(process.env.PREPARED_OWNER_EMAIL!);
  await page.goto('/quiz?mode=prepared', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('اختبار تجريبي جاهز', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ابدأ الاختبار', exact: true }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /نعم/ }).click();
  await expect(page.getByRole('button', { name: /نعم/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await expect(page.getByText('درجتك', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'اختبار تجريبي جاهز' })).toBeVisible();
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إظهار الملاحظات' }).click();
  await expect(page.getByRole('region', { name: 'ملاحظات السؤال' })).toBeVisible();
  await page.getByRole('button', { name: 'إنهاء المراجعة', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'المحاولات السابقة' }).click();
  await expect(page.getByRole('heading', { name: 'محاولاتك السابقة' })).toBeVisible();
  await page.getByRole('button', { name: /اختبار تجريبي جاهز/ }).click();
  await expect(page.getByRole('link', { name: 'تحليل', exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'مراجعة', exact: true }).first().click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();

  await login(process.env.PREPARED_OTHER_EMAIL!);
  const [otherList] = await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/v1/assessments/prepared-available') && response.status() === 200, { timeout: 120_000 }),
    page.goto('/quiz?mode=prepared', { waitUntil: 'domcontentloaded' }),
  ]);
  expect((await otherList.json()).quizzes.some((quiz: { id: string }) => quiz.id === id)).toBe(false);
  await expect(page.getByText('اختبار تجريبي جاهز', { exact: true })).toHaveCount(0);
  const forbidden = await page.request.post(`/api/v1/assessments/${id}/attempts`, { headers: { 'X-CSRF-Token': await csrf() }, data: { startKey: 'prepared-other-live-attempt' } });
  expect(forbidden.status()).toBe(403);

  await login(process.env.PREPARED_ADMIN_EMAIL!);
  await page.goto(`/tests/e2e/fixtures/prepared-admin-live.html?assessmentId=${id}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'إيقاف الإتاحة' }).click();
  await expect(page.getByText('الحالة: غير متاح')).toBeVisible();
  await login(process.env.PREPARED_OWNER_EMAIL!);
  const disabled = await page.request.post(`/api/v1/assessments/${id}/attempts`, { headers: { 'X-CSRF-Token': await csrf() }, data: { startKey: 'prepared-owner-after-disable' } });
  expect(disabled.status()).toBe(403);
  const [disabledList] = await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/v1/assessments/prepared-available') && response.status() === 200, { timeout: 120_000 }),
    page.goto('/quiz?mode=prepared', { waitUntil: 'domcontentloaded' }),
  ]);
  expect((await disabledList.json()).quizzes.some((quiz: { id: string }) => quiz.id === id)).toBe(false);
  await expect(page.getByText('اختبار تجريبي جاهز', { exact: true })).toHaveCount(0);
});

test('محاكي صارم بمادتين من الدخول إلى النتيجة على قاعدة محلية', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1', 'requires isolated Go and PostgreSQL');
  test.setTimeout(180_000);
  page.setDefaultTimeout(30_000);
  const id = process.env.PREPARED_MOCK_ID!;
  const login = async (email: string) => {
    const response = await page.request.post('/api/v1/auth/login', { data: { email, password: process.env.PREPARED_PASSWORD } });
    expect(response.status()).toBe(200);
  };
  await login(process.env.PREPARED_OWNER_EMAIL!);
  const started = page.waitForResponse(response => response.url().endsWith(`/assessments/${id}/attempts`) && response.request().method() === 'POST');
  await page.goto(`/assessments/${id}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const startResponse = await started;
  expect(startResponse.status()).toBe(201);
  const attemptId = (await startResponse.json()).attempt.id as string;
  const csrfResponse = await page.request.get('/api/v1/auth/csrf');
  const headers = { 'X-CSRF-Token': (await csrfResponse.json()).csrfToken as string };
  const answer = { selectedOptionIndex: 0, textAnswer: '', timeSpentSeconds: 0, markedForReview: false };
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await expect(page.getByText('سؤال القسم الثاني', { exact: true })).toHaveCount(0);
  const early = await page.request.put(`/api/v1/assessment-attempts/${attemptId}/answers/00000000-0000-0000-0000-000000000008`, { headers, data: answer });
  expect(early.status()).toBe(409);
  await page.goto(`/assessment-attempts/${attemptId}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /نعم/ }).click();
  await page.getByRole('button', { name: 'إنهاء القسم والانتقال' }).click();
  await page.getByRole('button', { name: 'تأكيد الانتقال' }).click();
  await expect(page.getByText('سؤال القسم الثاني', { exact: true })).toBeVisible();
  const nextCsrf = await page.request.get('/api/v1/auth/csrf');
  const locked = await page.request.put(`/api/v1/assessment-attempts/${attemptId}/answers/00000000-0000-0000-0000-000000000005`, { headers: { 'X-CSRF-Token': (await nextCsrf.json()).csrfToken }, data: answer });
  expect(locked.status()).toBe(409);
  await page.goto(`/assessment-attempts/${attemptId}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.getByText('سؤال القسم الثاني', { exact: true })).toBeVisible();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /صحيح/ }).click();
  await page.getByRole('button', { name: 'إنهاء القسم والانتقال' }).click();
  await page.getByRole('button', { name: 'تأكيد الانتقال' }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await expect(page.locator('#root').getByText('نقاط المحاكي', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();
  await expect(page.getByText(/ليست درجة قياس الرسمية أو ترتيبًا مئينيًا/)).toBeVisible();
  await expect(page.getByText('جاهز لتحدٍ جديد')).toHaveCount(0);
  const subjects = page.getByRole('region', { name: 'أداؤك لكل مادة' });
  for (const subject of ['مادة تجريبية', 'المادة الثانية']) {
    await expect(subjects.getByRole('progressbar', { name: `درجة ${subject}` })).toHaveAttribute('aria-valuenow', '100');
  }
  await page.reload({ waitUntil: 'domcontentloaded' });
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect(subjects.getByRole('progressbar')).toHaveCount(2);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await subjects.screenshot({ path: `test-results/assessment-live-subject-results-${width}.png` });
  }
  const firstSubject = page.getByRole('region', { name: 'أداؤك في مادة مادة تجريبية' });
  const secondSubject = page.getByRole('region', { name: 'أداؤك في مادة المادة الثانية' });
  await firstSubject.getByText('تفاصيل المهارات (1)').click();
  await expect(firstSubject.getByRole('progressbar', { name: 'مهارة فرعية تجريبية' })).toHaveCount(0);
  await expect(firstSubject.getByText('أدلة محدودة',{exact:true})).toBeVisible();
  await expect(firstSubject.getByRole('group', { name: /^المهارات الفرعية ضمن/ })).toHaveCount(0);
  await secondSubject.getByText('تفاصيل المهارات (2)').click();
  const subskills = secondSubject.getByRole('group', { name: 'المهارات الفرعية ضمن الهندسة' });
  await expect(subskills.getByRole('progressbar', { name: 'المساحة' })).toHaveCount(0);
  await expect(subskills.getByText('أدلة محدودة',{exact:true})).toBeVisible();
  await expect(secondSubject.getByRole('progressbar', { name: 'الهندسة' })).toHaveCount(0);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await subjects.screenshot({ path: `test-results/assessment-live-subject-skills-${width}.png` });
  }
  const sections = page.getByRole('region', { name: 'تفاصيل أقسام الاختبار' });
  await expect(sections.getByRole('heading', { name: 'القسم الأول' })).not.toBeVisible();
  await sections.getByText('تفاصيل الأقسام (2)', { exact: true }).click();
  await expect(sections.getByRole('heading')).toHaveText(['القسم الأول', 'القسم الثاني']);
  await expect(sections.getByText('1 أسئلة · 1 صحيح · 0 خطأ · 0 دون إجابة')).toHaveCount(2);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await sections.screenshot({ path: `test-results/assessment-live-section-results-${width}.png` });
  }
  await page.getByRole('button', { name: 'تفاصيل أكثر' }).click();
  const analysis = page.getByRole('dialog', { name: 'تحليل المهارات' });
  await expect(analysis.getByText('من الاختبار • 3 مهارات')).toBeVisible();
  await analysis.getByRole('button', { name: 'مادة تجريبية', exact: true }).click();
  await expect(analysis.getByRole('heading', { level: 3 })).toHaveText('مهارة فرعية تجريبية');
  await expect(analysis.getByRole('link', { name: 'فيديو' })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022.*content=lessons/);
  await expect(analysis.getByRole('link', { name: 'تدريب' })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022.*content=quizzes/);
  await analysis.getByRole('button', { name: 'الكل' }).click();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => analysis.evaluate(dialog => dialog.scrollWidth)).toBeLessThanOrEqual(width);
    await analysis.screenshot({ path: `test-results/assessment-live-skill-analysis-${width}.png` });
  }
  await page.keyboard.press('Escape');
  await expect(analysis).not.toBeVisible();
  const clip = await reviewVideoFixture(page);
  await page.route('**/review-fixture.webm', route => route.fulfill({ body: clip, contentType: 'video/webm' }));
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  const play = page.getByRole('button', { name: 'تشغيل شرح الفيديو' });
  await play.click();
  const video = page.getByRole('dialog', { name: 'شرح السؤال 1' });
  const media = video.locator('video');
  await expect.poll(() => media.evaluate(element => (element as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => video.evaluate(dialog => dialog.getBoundingClientRect().width)).toBeLessThan(width);
    await page.screenshot({ path: `test-results/assessment-review-video-${width}.png` });
  }
  await video.getByRole('button', { name: 'إغلاق مشغل الفيديو' }).click();
  await expect(video).toHaveCount(0);
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
});

test('انتهاء وقت قسم المحاكي يحفظ غير المجاب وينتقل للقسم التالي', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_MOCK_TIMED !== '1', 'requires timed isolated mock');
  test.setTimeout(180_000);
  const login = await page.request.post('/api/v1/auth/login', { data: { email: process.env.PREPARED_OWNER_EMAIL, password: process.env.PREPARED_PASSWORD } });
  expect(login.status()).toBe(200);
  await page.goto(`/assessments/${process.env.PREPARED_MOCK_ID}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.getByText('سؤال القسم الثاني', { exact: true })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /صحيح/ }).click();
  await page.getByRole('button', { name: 'إنهاء القسم والانتقال' }).click();
  await page.getByRole('button', { name: 'تأكيد الانتقال' }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#root').getByText('نقاط المحاكي', { exact: true }).locator('..').getByText('50%', { exact: true })).toBeVisible();
});

test('محاكي مرن يستعيد الإجابة بعد انقطاع حفظ مؤقت', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_MOCK_FLEXIBLE !== '1', 'requires isolated flexible mock');
  test.setTimeout(180_000);
  const login = await page.request.post('/api/v1/auth/login', { data: { email: process.env.PREPARED_OWNER_EMAIL, password: process.env.PREPARED_PASSWORD } });
  expect(login.status()).toBe(200);
  const id = process.env.PREPARED_MOCK_ID!;
  const started = page.waitForResponse(response => response.url().endsWith(`/assessments/${id}/attempts`) && response.request().method() === 'POST');
  await page.goto(`/assessments/${id}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const attemptId = (await (await started).json()).attempt.id as string;
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.route('**/api/v1/assessment-attempts/*/answers/00000000-0000-0000-0000-000000000005', route => route.abort('failed'), { times: 1 });
  await page.getByRole('button', { name: /نعم/ }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'التالي' })).toBeDisabled();
  await page.getByRole('button', { name: /نعم/ }).click();
  await expect(page.getByRole('button', { name: 'التالي' })).toBeEnabled();
  await page.goto(`/assessment-attempts/${attemptId}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.getByRole('button', { name: /نعم/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('سؤال القسم الثاني', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /صحيح/ }).click();
  await page.getByRole('button', { name: 'السابق' }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await expect(page.locator('#root').getByText('نقاط المحاكي', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();
});

test('انقطاع الشبكة الفعلي ثم استعادتها أثناء المحاكي المرن', async ({ page, context }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_MOCK_FLEXIBLE !== '1', 'requires isolated flexible mock');
  test.setTimeout(180_000);
  const login = await page.request.post('/api/v1/auth/login', { data: { email: process.env.PREPARED_OWNER_EMAIL, password: process.env.PREPARED_PASSWORD } });
  expect(login.status()).toBe(200);
  await page.goto(`/assessments/${process.env.PREPARED_MOCK_ID}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await context.setOffline(true);
  try {
    await page.getByRole('button', { name: /نعم/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'التالي' })).toBeDisabled();
  } finally {
    await context.setOffline(false);
  }
  await page.getByRole('button', { name: /نعم/ }).click();
  await expect(page.getByRole('button', { name: 'التالي' })).toBeEnabled();
  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('سؤال القسم الثاني', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /صحيح/ }).click();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#root').getByText('نقاط المحاكي', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();
});

test('فقد رد التسليم لا ينشئ نتيجة ثانية عند إعادة المحاولة', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_MOCK_FLEXIBLE !== '1', 'requires isolated flexible mock');
  test.setTimeout(180_000);
  const login = await page.request.post('/api/v1/auth/login', { data: { email: process.env.PREPARED_OWNER_EMAIL, password: process.env.PREPARED_PASSWORD } });
  expect(login.status()).toBe(200);
  await page.goto(`/assessments/${process.env.PREPARED_MOCK_ID}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /نعم/ }).click();
  const keys: string[] = [];
  await page.route('**/api/v1/assessment-attempts/*/submit', async route => {
    keys.push(route.request().postDataJSON().submissionKey);
    if (keys.length === 1) {
      const serverResponse = await route.fetch();
      expect(serverResponse.status()).toBe(200);
      await route.abort('failed');
    } else await route.continue();
  });
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await expect(page.locator('#root').getByText('نقاط المحاكي', { exact: true }).locator('..').getByText('50%', { exact: true })).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  const history = await page.request.get('/api/v1/assessment-attempts/results?page=1&limit=100');
  expect(history.status()).toBe(200);
  const matching = (await history.json()).items.filter((item: { assessmentId: string }) => item.assessmentId === process.env.PREPARED_MOCK_ID);
  // The history may include earlier tests when running the whole suite. Every
  // persisted attempt ID must be unique; the just-completed attempt occurs once.
  const attemptId = new URL(page.url()).pathname.split('/').pop();
  expect(matching.filter((item: { attemptId: string }) => item.attemptId === attemptId)).toHaveLength(1);
  expect(matching.find((item: { attemptId: string }) => item.attemptId === attemptId).assessmentKind).toBe('mock');
});

test('المهارة الضعيفة ترتبط بموضوع تأسيسها وتحمي النتيجة من طالب آخر', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_FOLLOWUP !== '1', 'requires isolated three-answer learner evidence fixture');
  test.setTimeout(180_000);
  const login = async (email: string) => {
    const response = await page.request.post('/api/v1/auth/login', { data: { email, password: process.env.PREPARED_PASSWORD } });
    expect(response.status()).toBe(200);
  };
  await login(process.env.PREPARED_OWNER_EMAIL!);
  const assessmentId = process.env.PREPARED_ASSESSMENT_ID!;
  const started = page.waitForResponse(response => response.url().endsWith(`/assessments/${assessmentId}/attempts`) && response.request().method() === 'POST');
  await page.goto(`/assessments/${assessmentId}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const attemptId = (await (await started).json()).attempt.id as string;
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  for(let i=0;i<3;i++){
    const saved=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
    await page.getByRole('button', { name: /لا$/ }).click();
    expect((await saved).status()).toBe(200);
    if(i<2) await page.getByRole('button',{name:'التالي',exact:true}).click();
  }
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByText('درجتك', { exact: true }).locator('..').getByText('0%', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('يحتاج مراجعة', { exact: true })).toBeVisible();
  const journey = page.getByRole('heading', { name: 'مسار ما بعد الاختبار' }).locator('..');
  await expect(journey.getByText('راجع موضع الخطأ', { exact: true })).toBeVisible();
  await expect(page.locator('a[href*="topic=00000000-0000-0000-0000-000000000019"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'تفاصيل أكثر' }).click();
  const skillDialog = page.getByRole('dialog', { name: 'تحليل المهارات' });
  await expect(skillDialog.getByRole('link', { name: 'فيديو' })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022&content=lessons$/);
  await expect(skillDialog.getByRole('link', { name: 'تدريب' })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022&content=quizzes$/);
  await page.keyboard.press('Escape');
  await expect(journey.getByRole('link', { name: /بدء التدريب/ })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022&content=quizzes$/);
  await expect(page.getByRole('link', { name: /فتح الدرس.*ابدأ بالشرح المرتبط/ })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022&content=lessons$/);
  await expect(page.getByRole('link', { name: /فتح الملف.*راجع الملف الداعم/ })).toHaveAttribute('href', /topic=00000000-0000-0000-0000-000000000022&content=support$/);
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printCalled = 'yes'; }; });
  await page.getByRole('button', { name: 'تحميل PDF' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-print-called', 'yes');
  const historyResponse = await page.request.get('/api/v1/assessment-attempts/results?page=1&limit=20');
  expect(historyResponse.status()).toBe(200);
  expect((await historyResponse.json()).items).toEqual(expect.arrayContaining([expect.objectContaining({ attemptId })]));
  const reportResponse = await page.request.get('/api/v1/reports/results?pathId=00000000-0000-4000-8000-000000000003&subjectId=00000000-0000-4000-8000-000000000004&page=1&limit=50');
  expect(reportResponse.status()).toBe(200);
  expect((await reportResponse.json()).items).toEqual(expect.arrayContaining([expect.objectContaining({ attemptId })]));
  const progressResponse = await page.request.get('/api/v1/mastery/progress?pathId=00000000-0000-4000-8000-000000000003&subjectId=00000000-0000-4000-8000-000000000004&page=1&limit=100');
  expect(progressResponse.status()).toBe(200);
  expect((await progressResponse.json()).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ skillId: '00000000-0000-0000-0000-000000000021' }),
  ]));
  await journey.getByRole('link', { name: /فتح التقرير/ }).click();
  await expect(page.getByLabel('مسار التقرير')).toHaveValue('00000000-0000-4000-8000-000000000003');
  await expect(page.getByLabel('مادة التقرير')).toHaveValue('00000000-0000-4000-8000-000000000004');
  const reportEntry = page.getByRole('article').filter({ hasText: 'اختبار تجريبي جاهز' });
  await expect(reportEntry).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/student-report-live-${width}.png`, fullPage: true });
  }
  await reportEntry.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/assessment-results/${attemptId}`));
  await page.getByRole('button', { name: /مراجعة الأسئلة/ }).click();
  await expect(page.getByText('الإجابة الصحيحة', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'اسأل المساعد النصي 💡' }).click();
  const assistant = page.getByTestId('question-assistant');
  const assistResponse = page.waitForResponse(response => response.url().endsWith('/api/v1/ai/question-assistant') && response.request().method() === 'POST');
  await assistant.getByRole('button', { name: 'تلميح', exact: true }).click();
  expect((await assistResponse).status()).toBe(200);
  await expect(assistant.getByText('شرح موثوق احتياطي')).toBeVisible();
  const saved = page.waitForResponse(response => response.url().endsWith('/review/questions/00000000-0000-0000-0000-000000000005/saved') && response.request().method() === 'PUT');
  await page.getByRole('button', { name: 'حفظ للمراجعة' }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByRole('button', { name: 'تم الحفظ' })).toBeVisible();
  const savedLibrary = await page.request.get('/api/v1/review/library?tab=saved&pathId=00000000-0000-4000-8000-000000000003&page=1&limit=20');
  expect(savedLibrary.status()).toBe(200);
  expect((await savedLibrary.json()).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ card: expect.objectContaining({ questionId: '00000000-0000-0000-0000-000000000005', savedForReview: true }) }),
  ]));
  await page.getByRole('button', { name: 'إنهاء المراجعة والعودة للملخص' }).click();
  await expect(page.getByRole('region', { name: 'أين كنت قويًا؟ وأين تحتاج دعم؟' }).getByText('مهارة فرعية تجريبية', { exact: true })).toBeVisible();
  await expect(page.getByText('موضوع تأسيس تجريبي').first()).toBeVisible();
  const explanation = await page.getByRole('link', { name: 'شرح التأسيس' }).getAttribute('href');
  const practice = await page.getByRole('link', { name: 'تدريبات الموضوع' }).getAttribute('href');
  expect(explanation).toContain('topic=00000000-0000-0000-0000-000000000022');
  expect(explanation).toContain('content=lessons');
  expect(practice).toContain('topic=00000000-0000-0000-0000-000000000022');
  expect(practice).toContain('content=quizzes');
  await page.screenshot({ path: 'test-results/weak-skill-live-result.png', fullPage: true });
  const fullReport = page.getByRole('button', { name: 'عرض التقرير الكامل' });
  const followUp = page.getByRole('region', { name: 'مهارات تحتاج متابعة' });
  const review = page.waitForResponse(response => response.url().endsWith(`/assessment-attempts/${attemptId}/review`));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const reviewResponse = await review;
  expect(reviewResponse.status()).toBe(200);
  const { detail } = await reviewResponse.json();
  if (process.env.PREPARED_EMPTY_MAPPED_TOPIC === '1') {
    const scopedSkill = detail.skillAnalysis.items.find((item: { skillId: string }) => item.skillId === '00000000-0000-0000-0000-000000000021');
    expect(scopedSkill.foundationTopics[0]).toEqual(expect.objectContaining({ id: '00000000-0000-0000-0000-000000000019' }));
    expect(scopedSkill.foundationTopics[0].hasLesson).not.toBe(true);
    expect(scopedSkill.foundationTopics[0].hasPractice).not.toBe(true);
  }
  expect(detail.skillAnalysis.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ answeredCount: 3, answeredAccuracy: 0, status: 'weak', foundationTopics: expect.arrayContaining([
      expect.objectContaining({ id: '00000000-0000-0000-0000-000000000022', hasLesson: true, hasPractice: true }),
    ]) }),
  ]));
  await fullReport.click();
  await expect(followUp.getByText('شرح مرتبط', { exact: true })).toBeVisible();
  await expect(followUp.getByText('تدريب قصير', { exact: true })).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await followUp.screenshot({ path: `test-results/assessment-live-follow-up-${width}.png` });
  }
  const videoFixture = await reviewVideoFixture(page);
  await page.route('**/review-fixture.webm', route => route.fulfill({ body: videoFixture, contentType: 'video/webm' }));
  const videoTrigger = followUp.getByRole('button', { name: 'شاهد الفيديو' });
  const selectedLesson = page.waitForResponse(response => response.url().includes('/learning-spaces/foundation/') && response.url().endsWith('/lessons/00000000-0000-0000-0000-000000000024'));
  await videoTrigger.click();
  expect((await selectedLesson).status()).toBe(200);
  const skillVideo = page.getByRole('dialog', { name: 'شرح مهارة مهارة فرعية تجريبية' });
  const clipMedia = skillVideo.locator('video');
  await expect.poll(() => clipMedia.evaluate(video => (video as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
  expect(await clipMedia.evaluate(video => (video as HTMLVideoElement).paused)).toBe(true);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => skillVideo.evaluate(dialog => dialog.getBoundingClientRect().width)).toBeLessThan(width);
    await page.screenshot({ path: `test-results/assessment-live-follow-up-video-${width}.png` });
  }
  await skillVideo.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect.poll(() => clipMedia.evaluate(video => (video as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(skillVideo).not.toBeVisible();
  await expect(videoTrigger).toBeFocused();
  const topicDialog = page.getByTestId('foundation-topic-dialog');
  await followUp.getByRole('link', { name: 'ملف داعم' }).click();
  await expect(topicDialog.getByRole('heading', { name: 'ملف دعم المهارة التجريبي' })).toBeVisible();
  await expect(topicDialog.getByRole('link', { name: 'فتح الملف' })).toHaveAttribute('href', 'https://example.invalid/foundation.pdf');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await fullReport.click();
  await followUp.getByRole('link', { name: 'راجع الشرح' }).click();
  await expect(topicDialog.getByRole('dialog', { name: 'الدرس المحدد' })).toHaveCount(0);
  await expect(topicDialog.getByText('موضوع تأسيس تجريبي', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(topicDialog.getByText('مقطع شرح تجريبي أول', { exact: true })).toBeVisible();
  await expect(topicDialog.getByText('مقطع شرح تجريبي ثان', { exact: true })).toBeVisible();
  await topicDialog.getByRole('button', { name: 'فتح الدرس: مقطع شرح تجريبي أول' }).click();
  await expect(topicDialog.getByRole('dialog', { name: 'الدرس المحدد' }).getByRole('heading', { name: 'مقطع شرح تجريبي أول' })).toBeVisible();
  await topicDialog.getByRole('button', { name: 'إغلاق مشغل الفيديو' }).click();
  await topicDialog.getByRole('button', { name: 'فتح الدرس: مقطع شرح تجريبي ثان' }).click();
  await expect(topicDialog.getByRole('dialog', { name: 'الدرس المحدد' }).getByRole('heading', { name: 'مقطع شرح تجريبي ثان' })).toBeVisible();
  await topicDialog.getByRole('button', { name: 'إغلاق مشغل الفيديو' }).click();
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await fullReport.click();
  await followUp.getByRole('link', { name: 'تدريب مناسب' }).click();
  await expect(topicDialog.getByRole('heading', { name: 'تدريب الموضوع التجريبي', exact: true })).toBeVisible({ timeout: 30_000 });
  await topicDialog.getByRole('button', { name: 'بدء التدريب: تدريب الموضوع التجريبي' }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible({ timeout: 30_000 });
  await login(process.env.PREPARED_OTHER_EMAIL!);
  const otherReview = await page.request.get(`/api/v1/assessment-attempts/${attemptId}/review`);
  expect([403, 404]).toContain(otherReview.status());
  const otherCsrf = await page.request.get('/api/v1/auth/csrf');
  const otherAssist = await page.request.post('/api/v1/ai/question-assistant', {
    headers: { 'X-CSRF-Token': (await otherCsrf.json()).csrfToken },
    data: { attemptId, questionId: '00000000-0000-0000-0000-000000000005', helpLevel: 'hint', message: '' },
  });
  expect([403, 404]).toContain(otherAssist.status());
  const otherReport = await page.request.get('/api/v1/reports/results?pathId=00000000-0000-4000-8000-000000000003&subjectId=00000000-0000-4000-8000-000000000004&page=1&limit=50');
  expect(otherReport.status()).toBe(200);
  expect((await otherReport.json()).items).not.toEqual(expect.arrayContaining([expect.objectContaining({ attemptId })]));
  console.log('genuine measured skill browser: three wrong answers, scoped recommendations, report and isolation');
});

test('الطالب ينفذ اختبار المدرسة ويرى نتيجته', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SCHOOL_ASSIGNMENT !== '1', 'requires isolated school assignment');
  test.setTimeout(180_000);
  const login = async (email: string) => {
    const response = await page.request.post('/api/v1/auth/login', { data: { email, password: process.env.PREPARED_PASSWORD } });
    expect(response.status()).toBe(200);
  };
  await login(process.env.PREPARED_OWNER_EMAIL!);
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  const studentNav = page.getByRole('navigation', { name: 'تنقل لوحة الطالب' });
  await studentNav.getByRole('link', { name: /الاختبارات المدرسية/ }).click();
  await expect(page).toHaveURL('/dashboard?tab=school-tests');
  await expect(page.getByText('اختبار تجريبي جاهز', { exact: true })).toBeVisible();
  const started = page.waitForResponse(response => response.url().endsWith('/assessment-assignments/00000000-0000-4000-8000-000000000091/start') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'ابدأ التكليف' }).click();
  const response = await started;
  expect(response.status()).toBe(201);
  const attemptId = (await response.json()).attempt.id as string;
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /لا$/ }).click();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByText('درجتك', { exact: true })).toBeVisible();
  const history = await page.request.get('/api/v1/assessment-attempts/results?page=1&limit=20');
  expect((await history.json()).items).toEqual(expect.arrayContaining([expect.objectContaining({ attemptId })]));
  await page.getByRole('button', { name: /مراجعة الأسئلة/ }).click();
  await expect(page.getByText('الإجابة الصحيحة', { exact: true })).toBeVisible();
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  await studentNav.getByRole('link', { name: /الاختبارات السابقة/ }).click();
  await expect(page).toHaveURL('/dashboard?tab=quizzes');
  const historyResult = page.getByRole('link', { name: 'عرض النتيجة' })
    .and(page.locator(`a[href="/assessment-results/${attemptId}"]`));
  await expect(historyResult).toBeVisible();
  await historyResult.click();
  await expect(page).toHaveURL(`/assessment-results/${attemptId}`);
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
  await login(process.env.PREPARED_OTHER_EMAIL!);
  const review = await page.request.get(`/api/v1/assessment-attempts/${attemptId}/review`);
  expect([403, 404]).toContain(review.status());
});

test('السؤال المصور يعرض الصورة والحروف فقط من قاعدة حقيقية', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_IMAGE_QUIZ !== '1', 'requires isolated image question');
  test.setTimeout(180_000);
  const login = await page.request.post('/api/v1/auth/login', { data: { email: process.env.PREPARED_OWNER_EMAIL, password: process.env.PREPARED_PASSWORD } });
  expect(login.status()).toBe(200);
  const started = page.waitForResponse(response => response.url().endsWith(`/assessments/${process.env.PREPARED_ASSESSMENT_ID}/attempts`) && response.request().method() === 'POST');
  await page.goto(`/assessments/${process.env.PREPARED_ASSESSMENT_ID}/start`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const initial = await (await started).json();
  expect(initial.attempt.questions[0].optionsEmbeddedInImage).toBe(true);
  expect(initial.attempt.questions[0].options.map((option: {index:number}) => option.index)).toEqual([0, 1, 2, 3]);
  await expect(page.getByRole('img', { name: 'صورة السؤال الكاملة' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('نص خاص بسياق الذكاء')).toHaveCount(0);
  await expect(page.getByText('قطعة خاصة بسياق الذكاء')).toHaveCount(0);
  await expect(page.getByText('نعم', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'A', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'B', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'C', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'D', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'A', exact: true }).click();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByText('درجتك', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();
  const review = await page.request.get(`/api/v1/assessment-attempts/${initial.attempt.id}/review`);
  expect(review.status()).toBe(200);
  expect((await review.json()).detail.questions[0].options.map((option: {index:number}) => option.index)).toEqual([0, 1, 2, 3]);
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.getByRole('img', { name: 'صورة السؤال الكاملة' })).toBeVisible();
  await expect(page.getByText('نص خاص بسياق الذكاء')).toHaveCount(0);
  await expect(page.getByText('قطعة خاصة بسياق الذكاء')).toHaveCount(0);
  await expect(page.getByText('نعم', { exact: true })).toHaveCount(0);
  await expect(page.getByText('A', { exact: true })).toBeVisible();
  await expect(page.getByText('B', { exact: true })).toBeVisible();
});

test('اختبار باركود يعرض صورة السؤال وحروفه ويصحح الإجابة', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_IMAGE_QUIZ !== '1', 'requires isolated image session');
  test.setTimeout(180_000);
  const code = process.env.PREPARED_PUBLIC_CODE!;
  let startRequests = 0;
  page.on('request', request => { if (request.url().endsWith(`/public-assessments/${code}/start`) && request.method() === 'POST') startRequests++; });
  const started = page.waitForResponse(response => response.url().endsWith(`/public-assessments/${code}/start`) && response.request().method() === 'POST');
  await page.goto(`/barcode-test/${code}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  const initial = await (await started).json();
  expect(initial.attempt.questions[0].options.map((option: {index:number}) => option.index)).toEqual([0, 1, 2, 3]);
  expect(startRequests).toBe(1);
  await expect(page.getByRole('img', { name: 'صورة السؤال الكاملة' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('img', { name: 'صورة السؤال الكاملة' }).click();
  const zoom = page.getByRole('dialog', { name: 'تكبير صورة السؤال' });
  await expect(zoom).toBeVisible();
  await zoom.getByRole('button', { name: 'إغلاق' }).click();
  await expect(zoom).toHaveCount(0);
  await expect(page.getByText('نص خاص بسياق الذكاء')).toHaveCount(0);
  await expect(page.getByText('نعم', { exact: true })).toHaveCount(0);
  await page.getByLabel('اسم المشارك').fill('طالب تجريبي');
  const labels = process.env.PREPARED_IMAGE_ARABIC === '1' ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'];
  for (const label of labels) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
  await page.getByRole('button', { name: labels[0], exact: true }).click();
  await page.getByRole('button', { name: 'إرسال الاختبار' }).click();
  await expect(page.getByText('100.0%')).toBeVisible({ timeout: 30_000 });
});

test('تقدم الدورة محفوظ لكل طالب على قاعدة محلية', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_COURSE_PROGRESS !== '1', 'requires isolated course and local database');
  test.setTimeout(180_000);
  const courseId = '00000000-0000-0000-0000-000000000031';
  const firstLesson = '00000000-0000-0000-0000-000000000033';
  async function login(email: string) {
    const response = await page.request.post('/api/v1/auth/login', {data:{email,password:process.env.PREPARED_PASSWORD}});
    expect(response.status()).toBe(200);
  }
  await login(process.env.PREPARED_OWNER_EMAIL!);
  await page.goto(`/learning/courses/${courseId}?lesson=${firstLesson}`, {waitUntil:'domcontentloaded'});
  await expect(page.getByText('محتوى الدرس الأول')).toBeVisible({timeout:30000});
  await page.getByRole('button',{name:'الشهادة والإنجاز'}).click();
  await expect(page.getByTestId('course-certificate-progress')).toHaveText('0%');
  await page.getByRole('button',{name:'تحديد كمكتمل'}).click();
  await expect(page.getByTestId('course-certificate-progress')).toHaveText('50%');
  const response = await page.request.get(`/api/v1/learning-progress/courses/${courseId}/completed`);
  expect(response.status()).toBe(200);
  expect((await response.json()).completedLessonIds).toEqual([firstLesson]);
  await page.reload();
  await page.getByRole('button',{name:'الشهادة والإنجاز'}).click();
  await expect(page.getByTestId('course-certificate-progress')).toHaveText('50%');
  await login(process.env.PREPARED_OTHER_EMAIL!);
  await page.reload();
  await page.getByRole('button',{name:'الشهادة والإنجاز'}).click();
  await expect(page.getByTestId('course-certificate-progress')).toHaveText('0%');
  const other = await page.request.get(`/api/v1/learning-progress/courses/${courseId}/completed`);
  expect((await other.json()).completedLessonIds).toEqual([]);
});


test('اختبار الدرس والنتيجة والمراجعة والعودة بقاعدة محلية', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_COURSE_PROGRESS !== '1', 'requires isolated course and local database');
  test.setTimeout(240_000);
  page.setDefaultTimeout(45_000);
  const courseId = '00000000-0000-0000-0000-000000000031';
  const lessonId = '00000000-0000-0000-0000-000000000033';
  const destination = `/learning/courses/${courseId}?lesson=${lessonId}`;
  const login = await page.request.post('/api/v1/auth/login', {data:{email:process.env.PREPARED_OWNER_EMAIL,password:process.env.PREPARED_PASSWORD}});
  expect(login.status()).toBe(200);
  await page.goto(destination, {waitUntil:'domcontentloaded'});
  await expect(page.getByText('محتوى الدرس الأول')).toBeVisible();
  await expect(page.getByRole('heading',{name:'اختبار تجريبي جاهز'})).toBeVisible();
  await page.getByRole('button',{name:'بدء الاختبار',exact:true}).click();
  await expect(page).toHaveURL(/assessment-attempts\//);
  await expect(page.getByRole('heading',{name:'سؤال تجريبي'})).toBeVisible();
  await expect(page.getByRole('link',{name:'العودة إلى الدرس'})).toHaveAttribute('href',destination);
  await page.getByRole('button',{name:'أ نعم',exact:true}).click();
  await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  await expect(page.getByRole('heading',{name: 'نتيجة الاختبار', exact: true})).toBeVisible();
  await expect(page).toHaveURL(/assessment-results\//);
  await expect(page.getByRole('heading',{name:'اختبار تجريبي جاهز'})).toBeVisible();
  await expect(page.getByRole('link',{name:'العودة إلى الدرس'})).toHaveAttribute('href',destination);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.getByRole('link',{name:'العودة إلى الدرس'})).toHaveAttribute('href',destination);
  await page.getByRole('link',{name:'العودة إلى الدرس'}).click();
  await expect(page.getByRole('heading',{name:'الدرس التجريبي الأول',level:2})).toBeVisible();
  await expect(page.getByText('محتوى الدرس الأول')).toBeVisible();
});


test('شراء باقة الدورات يفتح اختبار الدرس بعد المراجعة محليًا', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_COURSE_PURCHASE !== '1', 'requires isolated checkout and database');
  test.setTimeout(300_000);
  page.setDefaultTimeout(45_000);
  const courseId='00000000-0000-0000-0000-000000000031';
  const lessonId='00000000-0000-0000-0000-000000000033';
  const pathId='00000000-0000-4000-8000-000000000003';
  const destination=`/learning/courses/${courseId}?lesson=${lessonId}`;
  async function login(email:string) {
    const response=await page.request.post('/api/v1/auth/login',{data:{email,password:process.env.PREPARED_PASSWORD}});
    expect(response.status()).toBe(200); return (await response.json()).csrfToken as string;
  }
  await login(process.env.PREPARED_OWNER_EMAIL!);
  await page.goto(destination,{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('heading',{name:'اختبار تجريبي جاهز'})).toBeVisible();
  await page.getByRole('link',{name:'فتح الباقة'}).click();
  await expect(page).toHaveURL(url => url.pathname === `/category/${pathId}` && url.searchParams.get('tab') === 'packages');
  const card=page.getByTestId('path-package-card').filter({hasText:'باقة الدورات التجريبية'});
  await expect(card).toBeVisible();
  await card.getByRole('button',{name:'اشترك الآن'}).click();
  const modal=page.getByTestId('payment-modal-shell');
  await modal.getByTestId('payment-continue-purchase').click();
  await modal.getByRole('button',{name:/تحويل بنكي/}).click();
  await modal.getByPlaceholder('اسم صاحب الحساب المحول منه (اختياري)').fill('طالب تجريبي');
  await modal.getByPlaceholder('اسم البنك المحوّل منه (اختياري)').fill('بنك تجريبي');
  await modal.getByPlaceholder('رقم مرجع التحويل (اختياري)').fill('LIVE-REF-123');
  await modal.getByPlaceholder('رابط إيصال HTTPS (اختياري)').fill('https://example.invalid/receipt');
  const submitted=page.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/checkout/requests')&&r.request().method()==='POST');
  await modal.getByRole('button',{name:'إنشاء طلب شراء'}).click();
  const response=await submitted; expect(response.status()).toBe(201);
  const payment=(await response.json()).request;
  expect(payment).toMatchObject({productId:process.env.PREPARED_PACKAGE_ID,transferSenderName:'طالب تجريبي',transferSenderBank:'بنك تجريبي',transferReference:'LIVE-REF-123',transferReceiptUrl:'https://example.invalid/receipt',status:'pending'});
  await expect(modal.getByText('تم تسجيل الطلب بنجاح')).toBeVisible();
  await page.goto(destination,{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('link',{name:'فتح الباقة'})).toBeVisible();
  const adminCsrf=await login(process.env.PREPARED_ADMIN_EMAIL!);
  const approved=await page.request.patch(`/api/v1/commerce/admin/payment-requests/${payment.id}/review`,{headers:{'X-CSRF-Token':adminCsrf},data:{expectedRevision:payment.revision,status:'paid',approvalEvidence:'local test transfer'}});
  expect(approved.status()).toBe(200);
  await login(process.env.PREPARED_OWNER_EMAIL!);
  await page.goto(destination,{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('button',{name:'بدء الاختبار',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'بدء الاختبار',exact:true}).click();
  await expect(page.getByRole('heading',{name:'سؤال تجريبي'})).toBeVisible();
});

// This real pinned fixture contains four short numeric choices. Assert that the
// layout uses the available room without wrapping/clipping the choice text.
async function assertShortNumericChoices(page: Page, grid: Locator, width: number, columns: number) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const tiles = grid.locator(':scope > *');
  await expect(tiles).toHaveCount(4);
  for (const value of ['٥ م/ث', '١٠ م/ث', '١٥ م/ث', '٢٠ م/ث']) {
    await expect(grid.getByText(value, { exact: true })).toBeVisible();
  }
  await expect.poll(() => grid.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length)).toBe(columns);
  await expect.poll(() => grid.evaluate(node => {
    const gridBox = node.getBoundingClientRect();
    const boxes = [...node.children].map(tile => tile.getBoundingClientRect());
    const rows = new Set(boxes.map(box => Math.round(box.top))).size;
    const readable = [...node.children].every(tile => {
      const box = tile.getBoundingClientRect();
      const text = tile.querySelector('.choice-fit-text');
      if (!text) return false;
      const range = document.createRange();
      range.selectNodeContents(text);
      const glyphs = [...range.getClientRects()];
      return glyphs.length > 0 && glyphs.every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) &&
        Math.max(...glyphs.map(rect => rect.bottom)) - Math.min(...glyphs.map(rect => rect.top)) <= Math.max(...glyphs.map(rect => rect.height)) + 1;
    });
    return { rows, readable, inside: boxes.every(box => box.width > 0 && box.height > 0 && box.left >= gridBox.left - 1 && box.right <= gridBox.right + 1) };
  })).toEqual({ rows: 4 / columns, readable: true, inside: true });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test('Question notes and learner review layout on real Go and PostgreSQL', async ({ page, browser, baseURL }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_QUESTION_NOTES !== '1', 'requires isolated question note fixtures');
  const baseline = process.env.PREPARED_QUESTION_NOTES_BASELINE === '1';
  const screenshots = process.env.PREPARED_QUESTION_SCREENSHOTS;
  const stem = 'ما سرعة الجسم في الشكل المجاور؟';
  const questionId = '00000000-0000-0000-0000-000000000005';
  const note = 'الوحدة في الرسم تحتاج مراجعة.';
  const login = async (actor: typeof page, email: string) => {
    await actor.goto('/login');
    await actor.locator('#smart-login-input').fill(email);
    await actor.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const written = actor.waitForResponse(response => response.url().endsWith('/auth/login') && response.request().method() === 'POST');
    await actor.locator('#smart-login-submit').click();
    expect((await written).status()).toBe(200);
    await expect(actor).not.toHaveURL(/\/login(?:\?|$)/);
  };
  await login(page, process.env.PREPARED_OWNER_EMAIL!);
  await page.goto(`/assessments/${process.env.PREPARED_ASSESSMENT_ID}/start`);
  const attemptStem = page.getByRole('heading', { name: baseline ? `LIVE-Q · ${stem}` : stem, exact: true });
  await expect(attemptStem).toBeVisible();
  const attemptCard = attemptStem.locator('xpath=ancestor::section[1]');
  if (!baseline) await expect(attemptCard).not.toContainText(/LIVE-Q|742|السؤال 1 من 1/);
  const attemptImage = attemptCard.getByRole('img', { name: 'رسم الحركة التجريبي' });
  await expect.poll(() => attemptImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(400);
  if (!baseline) {
    const grid = attemptCard.getByRole('group', { name: 'الاختيارات' });
    for (const [width, count] of [[390, 2], [650, 2], [820, 4], [1100, 4], [1440, 4]]) {
      await page.setViewportSize({ width, height: 900 });
      await assertShortNumericChoices(page, grid, width, count);
      if (screenshots) await page.screenshot({ path: `${screenshots}/after-attempt-${width}.png`, fullPage: true, animations: 'disabled' });
    }
  }
  await page.getByRole('button', { name: /٥ م\/ث$/ }).first().click();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page).toHaveURL(/\/assessment-results\/[0-9a-f-]+/);
  await expect(page.getByText('درجتك', { exact: true }).locator('..').getByText('100%', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /مراجعة الأسئلة/ }).click();
  const card = page.getByRole('region', { name: 'السؤال الحالي' }).locator('article');
  const reviewImage = card.getByRole('img', { name: 'رسم الحركة التجريبي' });
  await expect.poll(() => reviewImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(400);
  await expect(card.getByRole('heading', { name: baseline ? `LIVE-Q · ${stem}` : stem, exact: true })).toBeVisible();
  if (!baseline) await expect(card).not.toContainText(/LIVE-Q|742|سؤال 1/);
  for (const [width, height, count] of [[390, 844, 2], [820, 1180, 4], [1440, 900, 4]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await card.evaluate(node => getComputedStyle(node).direction)).toBe('rtl');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (!baseline) {
      const grid = card.getByRole('group', { name: 'الاختيارات' });
      await assertShortNumericChoices(page, grid, width, count);
    }
    if (screenshots) await page.screenshot({ path: `${screenshots}/${baseline ? 'before' : 'after'}-review-${width}.png`, fullPage: true, animations: 'disabled' });
  }
  if (baseline) return;
  const noteTrigger = card.getByRole('button', { name: 'إرسال ملحوظة', exact: true });
  await noteTrigger.click();
  const input = card.getByRole('textbox', { name: 'إيه المشكلة في السؤال؟' });
  const send = card.getByRole('button', { name: 'إرسال إلى بنك الأسئلة' });
  await expect(send).toBeDisabled();
  await input.fill('س'.repeat(501));
  await expect(send).toBeDisabled();
  await input.press('Escape');
  await expect(noteTrigger).toBeFocused();
  await noteTrigger.press('Enter');
  await input.fill(note);
  const attemptPath = new URL(page.url()).pathname.split('/').at(-1);
  const writePath = `/api/v1/assessment-attempts/${attemptPath}/questions/${questionId}/note`;
  const saving = page.waitForResponse(response => response.url().endsWith(writePath) && response.request().method() === 'PUT');
  await send.click();
  const saved = await saving;
  expect(saved.status()).toBe(204);
  expect(saved.request().postDataJSON()).toEqual({ note });
  await expect(card.getByText('وصلت ملحوظتك إلى بنك الأسئلة.')).toBeVisible();
  if (screenshots) await page.screenshot({ path: `${screenshots}/after-note-sent.png`, fullPage: true, animations: 'disabled' });
  await page.reload();
  await card.getByRole('button', { name: 'إرسال ملحوظة', exact: true }).click();
  await expect(input).toHaveValue(note);
  await expect(card.getByRole('button', { name: 'تعديل الملحوظة' })).toBeVisible();
  expect((await page.request.get('/api/v1/assessment-attempts/question-notes')).status()).toBe(403);
  expect((await page.request.put(writePath, { data: { note } })).status()).toBe(403);
  const csrf = (await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  const headers = { 'X-CSRF-Token': csrf };
  expect((await page.request.put(writePath, { headers, data: { note } })).status()).toBe(204);
  expect((await page.request.put(writePath, { headers, data: { note: ' ' } })).status()).toBe(400);
  expect((await page.request.put(writePath.replace(questionId, '00000000-0000-0000-0000-000000000008'), { headers, data: { note } })).status()).toBe(404);
  const otherContext = await browser.newContext({ baseURL });
  const adminContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await login(other, process.env.PREPARED_OTHER_EMAIL!);
    const otherCsrf = (await (await other.request.get('/api/v1/auth/csrf')).json()).csrfToken;
    expect((await other.request.put(writePath, { headers: { 'X-CSRF-Token': otherCsrf }, data: { note } })).status()).toBe(404);
    expect(await (await other.request.get(writePath)).json()).toEqual({ note: null });
    const admin = await adminContext.newPage();
    await login(admin, process.env.PREPARED_ADMIN_EMAIL!);
    await admin.goto('/admin-dashboard/questions');
    await admin.getByRole('tab', { name: 'ملاحظات الطلاب' }).click();
    const panel = admin.getByRole('region', { name: 'ملاحظات الطلاب على الأسئلة' });
    await expect(panel.getByText('1 ملاحظة', { exact: true })).toBeVisible();
    await panel.getByRole('button', {name:'عرض البلاغات'}).click();
    await expect(panel.getByText(note, { exact: true })).toHaveCount(1);
    await expect(panel.getByText('الاختبار: اختبار تجريبي جاهز', { exact: true })).toBeVisible();
    await expect(panel.getByText('النسخة المبلّغ عنها: 1')).toBeVisible();
    const codeButton = panel.getByLabel('عرض كود السؤال');
    await expect(panel.getByText('LIVE-Q', { exact: true })).toBeHidden();
    await codeButton.click();
    await expect(panel.getByText('LIVE-Q', { exact: true })).toBeVisible();
    if (screenshots) await admin.screenshot({ path: `${screenshots}/after-staff-note.png`, fullPage: true, animations: 'disabled' });
    for (const [width,height] of [[390,844],[820,1180],[1440,900]]) {
      await admin.setViewportSize({width,height});
      await panel.scrollIntoViewIfNeeded();
      const bounds = await panel.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width+1);
      if (screenshots) await admin.screenshot({path:`${screenshots}/note-groups-${width}.png`,fullPage:true,animations:'disabled'});
    }
    const stateWrite=admin.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().includes('/question-note-groups/'));
    await panel.getByRole('button',{name:'قيد المراجعة',exact:true}).click();
    expect((await stateWrite).status()).toBe(204);
    await expect(panel.getByText('قيد المراجعة',{exact:true})).toBeVisible();
    await panel.getByRole('button', { name: 'فتح السؤال في البنك' }).click();
    await expect(admin.getByRole('heading', { name: 'مراجعة وتعديل عرض السؤال' })).toBeVisible();
    const groupsPath = '/api/v1/assessment-attempts/question-note-groups';
    expect((await page.request.get(groupsPath)).status()).toBe(403);
    const groupedResponse = await admin.request.get(groupsPath);
    expect(groupedResponse.status()).toBe(200);
    const group = (await groupedResponse.json()).items[0];
    expect(group).toMatchObject({ questionId, questionVersion: 1, noteCount: 1, status: 'in_review' });
    const detailsPath = groupsPath + '/' + questionId + '/1';
    const details = await (await admin.request.get(detailsPath)).json();
    expect(details.items).toEqual([expect.objectContaining({ note, assessmentTitle: 'اختبار تجريبي جاهز' })]);
    expect(JSON.stringify(details)).not.toContain(attemptPath!);
    const adminCsrf = (await (await admin.request.get('/api/v1/auth/csrf')).json()).csrfToken;
    const staffHeaders = { 'X-CSRF-Token': adminCsrf };
    expect((await admin.request.patch(detailsPath, { data: {status: 'resolved', expectedRevision: group.revision} })).status()).toBe(403);
    expect((await admin.request.patch(detailsPath, {headers: staffHeaders, data: {status: 'resolved', expectedRevision: group.revision}})).status()).toBe(204);
    expect((await admin.request.patch(detailsPath, {headers: staffHeaders, data: {status: 'in_review', expectedRevision: group.revision}})).status()).toBe(409);
    expect((await page.request.put(writePath, {headers, data: {note}})).status()).toBe(204);
    const resolved = (await (await admin.request.get(groupsPath)).json()).items[0];
    expect(resolved).toMatchObject({status: 'resolved', revision: group.revision + 1});
    expect((await page.request.put(writePath, {headers, data: {note: note + ' تحديث'}})).status()).toBe(204);
    const reopened = (await (await admin.request.get(groupsPath)).json()).items[0];
    expect(reopened).toMatchObject({status: 'new', revision: resolved.revision + 1, noteCount: 1});
    expect((await page.request.put(writePath, {headers, data: {note}})).status()).toBe(204);
    const beforeRace = (await (await admin.request.get(groupsPath)).json()).items[0];
    const [staffRace, learnerRace] = await Promise.all([
      admin.request.patch(detailsPath, {headers: staffHeaders, data: {status:'resolved',expectedRevision:beforeRace.revision}}),
      page.request.put(writePath,{headers,data:{note:note+' مراجعة متزامنة'}}),
    ]);
    expect([204,409]).toContain(staffRace.status());
    expect(learnerRace.status()).toBe(204);
    expect((await (await admin.request.get(groupsPath)).json()).items[0].status).toBe('new');
    expect((await page.request.put(writePath,{headers,data:{note}})).status()).toBe(204);
    await other.goto(`/assessments/${process.env.PREPARED_ASSESSMENT_ID}/start`);
    await expect(other.getByRole('heading',{name:stem,exact:true})).toBeVisible();
    await other.getByRole('button',{name:/١٠ م\/ث$/}).first().click();
    await other.getByRole('button',{name:'إنهاء الاختبار'}).click();
    await other.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
    await expect(other).toHaveURL(/\/assessment-results\/[0-9a-f-]+/);
    await other.getByRole('button',{name:/مراجعة الأسئلة/}).click();
    const otherCard=other.getByRole('region',{name:'السؤال الحالي'}).locator('article');
    await otherCard.getByRole('button',{name:'إرسال ملحوظة',exact:true}).click();
    await otherCard.getByRole('textbox',{name:'إيه المشكلة في السؤال؟'}).fill('أحتاج توضيح الرسم.');
    await otherCard.getByRole('button',{name:'إرسال إلى بنك الأسئلة'}).click();
    await expect(otherCard.getByText('وصلت ملحوظتك إلى بنك الأسئلة.')).toBeVisible();
    const accumulated=(await (await admin.request.get(groupsPath)).json()).items;
    expect(accumulated).toHaveLength(1);
    expect(accumulated[0]).toMatchObject({noteCount:2,questionVersion:1,status:'new'});
    const accumulatedDetails=(await (await admin.request.get(detailsPath)).json()).items;
    expect(accumulatedDetails).toHaveLength(2);
    expect(accumulatedDetails.map((n:{note:string})=>n.note)).toEqual(expect.arrayContaining([note,'أحتاج توضيح الرسم.']));
    console.log('genuine grouped question reports: two learners, one pinned question group, source titles, staff status, stale conflict, idempotent retry and concurrent reopen');
    const response = await admin.request.get('/api/v1/assessment-attempts/question-notes');
    const { items } = await response.json();
    expect(items).toHaveLength(2);
    expect(items).toEqual(expect.arrayContaining([expect.objectContaining({ questionId, questionVersion: 1, note })]));
    expect(JSON.stringify(items)).not.toContain(attemptPath!);
  } finally {
    await otherContext.close();
    await adminContext.close();
  }
});

async function learnerGridLogin(page: Page) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const login = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

async function assertLearnerGrid(page: Page, scope: Locator, testInfo: TestInfo, name: string) {
  const grid = scope.getByRole('group', { name: 'الاختيارات' });
  const tiles = grid.locator(':scope > *');
  await expect(tiles).toHaveCount(4);
  for (const label of ['A', 'B', 'C', 'D']) {
    await expect(grid.getByText(label, { exact: true })).toBeVisible();
  }
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await assertShortNumericChoices(page, grid, width, width === 390 ? 2 : 4);
    await expect.poll(() => tiles.evaluateAll(els => {
      const boxes = els.map(el => el.getBoundingClientRect());
      // Correct-answer feedback may grow a row. Equal widths and aligned
      // heights within each row matter; different rows need not match.
      return boxes.every(box => Math.abs(box.width - boxes[0]!.width) < 1 &&
        boxes.filter(other => Math.abs(other.top - box.top) < 1).every(other => Math.abs(other.height - box.height) < 1));
    })).toBe(true);
    await scope.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), animations: 'disabled' });
  }
}

test('Learner choice grid: saved library and practice use the real pinned question', async ({ page }, testInfo) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_LEARNER_CHOICE_GRID !== '1', 'requires isolated Go and PostgreSQL fixture');
  test.setTimeout(42_000);
  const pathId = '00000000-0000-4000-8000-000000000003';
  const subjectId = '00000000-0000-4000-8000-000000000004';
  await learnerGridLogin(page);
  await page.goto(`/dashboard?pathId=${pathId}&subjectId=${subjectId}&tab=review&mode=saved`);
  const library = page.locator('article').filter({ has: page.getByRole('heading', { name: 'أي قيمة تمثل سرعة الجسم؟' }) });
  await expect(library.getByText('الإجابة الصحيحة', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'إظهار الحل' }).click();
  await expect(library.getByText('الإجابة الصحيحة', { exact: true })).toBeVisible();
  await assertLearnerGrid(page, library, testInfo, 'saved-library');
  await page.getByRole('link', { name: 'تدرّب على هذه الأسئلة' }).click();
  const practice = page.locator('section').filter({ has: page.getByRole('heading', { name: 'أي قيمة تمثل سرعة الجسم؟' }) });
  await assertLearnerGrid(page, practice, testInfo, 'saved-practice');
  const submit = page.getByRole('button', { name: 'تحقق وسجّل المراجعة' });
  await expect(submit).toBeDisabled();
  const correct = practice.getByRole('group', { name: 'الاختيارات' }).getByRole('button', { name: /(?:A|B|C|D) ٥ م\/ث$/ });
  await correct.click();
  await expect(correct).toHaveAttribute('aria-pressed', 'true');
  const answer = page.waitForResponse(r => /\/review\/cards\/[^/]+\/answer$/.test(r.url()) && r.request().method() === 'POST');
  await submit.click();
  const result = await answer;
  expect(result.status()).toBe(200);
  expect((await result.json()).result).toEqual(expect.objectContaining({ questionVersion: 1, selectedOptionIndex: 0, correct: true }));
  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByRole('heading', { name: 'اكتملت دفعة المراجعة' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('group', { name: 'الاختيارات' })).toHaveCount(0);
});

test('Learner choice grid: in-video answer pauses playback and persists', async ({ page }, testInfo) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_LEARNER_CHOICE_GRID !== '1', 'requires isolated Go and PostgreSQL fixture');
  test.setTimeout(42_000);
  const courseId = '00000000-0000-0000-0000-000000000091';
  const lessonId = '00000000-0000-0000-0000-000000000093';
  const answersPath = `/api/v1/learning-spaces/courses/${courseId}/lessons/${lessonId}/interactive-answers`;
  await learnerGridLogin(page);
  const clip = await reviewVideoFixture(page);
  await page.route('**/review-fixture.webm', r => r.fulfill({ body: clip, contentType: 'video/webm' }));
  await page.goto(`/learning/courses/${courseId}?lesson=${lessonId}`);
  const video = page.locator('video').first();
  const overlay = page.getByRole('dialog', { name: 'سؤال تفاعلي أثناء الدرس' });
  await expect.poll(() => video.evaluate(el => (el as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
  const player = page.getByRole('button', { name: 'تشغيل', exact: true }).first();
  await player.click();
  await expect(overlay).toBeVisible();
  expect(await video.evaluate(el => (el as HTMLVideoElement).paused)).toBe(true);
  await assertLearnerGrid(page, overlay.locator(':scope > div'), testInfo, 'video-question');
  const choices = overlay.getByRole('group', { name: 'الاختيارات' }).getByRole('button');
  const waitForGrade = () => page.waitForResponse(r => r.url().endsWith(`${answersPath}/submit`) && r.request().method() === 'POST');
  const wrongGrade = waitForGrade();
  await choices.nth(1).click();
  const wrong = await wrongGrade;
  expect(wrong.status()).toBe(200);
  expect(await wrong.json()).toMatchObject({ correct: false, completed: false });
  await expect(overlay.getByText(/إجابة غير صحيحة/)).toBeVisible();
  const correctGrade = waitForGrade();
  await choices.first().click();
  const correct = await correctGrade;
  expect(correct.status()).toBe(200);
  expect(await correct.json()).toMatchObject({ correct: true, completed: true });
  const persisted = await page.request.get(answersPath);
  expect(persisted.status()).toBe(200);
  expect((await persisted.json()).answeredQuestionIds).toEqual(['speed-choice-grid']);
  await page.reload();
  await expect(page.getByText(/تم إجابة 1 من 1/)).toBeVisible();
});

test('subject and foundation placement mode guard actual', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_MODE_GUARD !== '1', 'local disposable fixture only');
  const path='00000000-0000-4000-8000-000000000003', subject='00000000-0000-4000-8000-000000000004';
  const exam=process.env.PREPARED_ASSESSMENT_ID!, practice='00000000-0000-0000-0000-000000000026';
  const trainingLegacy='00000000-0000-0000-0000-000000000099', testsLegacy='00000000-0000-0000-0000-000000000098';
  const admin=await page.request.post('/api/v1/auth/login',{data:{email:process.env.PREPARED_ADMIN_EMAIL,password:process.env.PREPARED_PASSWORD}});
  expect(admin.status()).toBe(200);
  const authHeaders={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
  const place=async(id:string,slot:string,topicId='')=>page.request.post('/api/v1/assessments/'+id+'/placements',{headers:authHeaders,data:{slot,pathId:path,subjectId:subject,topicId,accessType:'free',isVisible:true}});
  const invalid=await place(exam,'foundation','00000000-0000-0000-0000-000000000023');
  expect(invalid.status(),'exam must be rejected in foundation, not merely duplicate').toBe(409);
  await page.context().clearCookies();
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const ready=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click(); expect((await ready).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  for (const [slot,id,title] of [['training',trainingLegacy,'اختبار تجريبي جاهز'],['tests',testsLegacy,'تدريب الموضوع التجريبي']]) {
    const available=await page.request.get('/api/v1/assessment-placements/available?pathId='+path+'&subjectId='+subject+'&slot='+slot);
    expect(available.status()).toBe(200);
    expect((await available.json()).items).not.toEqual(expect.arrayContaining([expect.objectContaining({placementId:id})]));
    const progress=await page.request.get('/api/v1/assessment-placements/subject-progress?pathId='+path+'&subjectId='+subject+'&slot='+slot);
    expect(progress.status()).toBe(200);
    expect((await progress.json()).total).toBe(0);
    await page.goto('/assessments?pathId='+path+'&subjectId='+subject+'&slot='+slot);
    await expect(page.getByRole('heading',{name:'لا توجد اختبارات مطلوبة هنا الآن'})).toBeVisible();
    await expect(page.getByRole('article').filter({hasText:title})).toHaveCount(0);
    const csrf={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const start=await page.request.post('/api/v1/assessment-placements/'+id+'/start',{headers:csrf,data:{startKey:'mode-audit-'+slot}});
    expect([403,404,409]).toContain(start.status());
  }
  const preview=await page.request.get('/api/v1/assessments/'+exam+'/access'); expect(preview.status()).toBe(200);
  const access=await preview.json(); expect(access.accessAllowed??access.allowed).toBe(false);
  await page.goto('/category/'+path+'?subject='+subject+'&tab=skills&topic=00000000-0000-0000-0000-000000000022&content=quizzes');
  const dialog=page.getByTestId('foundation-topic-dialog');
  await expect(dialog.getByRole('heading',{name:'تدريب الموضوع التجريبي',exact:true})).toBeVisible();
  await expect(dialog.getByRole('heading',{name:'اختبار تجريبي جاهز',exact:true})).toHaveCount(0);
  await dialog.getByRole('button',{name:'بدء التدريب: تدريب الموضوع التجريبي'}).click();
  await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();

  // Historical rows stay visible to staff for remediation; no need to
  // delete learner history. Hiding is allowed, exposing it again is not.
  expect((await page.request.post('/api/v1/auth/login',{data:{email:process.env.PREPARED_ADMIN_EMAIL,password:process.env.PREPARED_PASSWORD}})).status()).toBe(200);
  const staffHeaders={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
  const staffList=await page.request.get('/api/v1/assessments/'+exam+'/placements');
  expect(staffList.status()).toBe(200);
  const old=(await staffList.json()).items.find((x:{id:string})=>x.id===trainingLegacy);
  expect(old).toBeDefined();
  const hidden=await page.request.patch('/api/v1/assessment-placements/'+trainingLegacy,{headers:staffHeaders,data:{expectedUpdatedAt:old.updatedAt,isVisible:false,accessType:'free',sortOrder:old.sortOrder}});
  expect(hidden.status()).toBe(200);
  const hiddenRow=(await hidden.json()).placement;
  const reenable=await page.request.patch('/api/v1/assessment-placements/'+trainingLegacy,{headers:staffHeaders,data:{expectedUpdatedAt:hiddenRow.updatedAt,isVisible:true,accessType:'free',sortOrder:old.sortOrder}});
  expect(reenable.status()).toBe(409);
  for (const [id,slot,accessType] of [[exam,'tests','free'],[practice,'training','package']]) {
    const correct=await page.request.post('/api/v1/assessments/'+id+'/placements',{headers:staffHeaders,data:{slot,pathId:path,subjectId:subject,accessType,isVisible:true}});
    expect(correct.status()).toBe(201);
  }
  expect((await page.request.post('/api/v1/auth/login',{data:{email:process.env.PREPARED_OWNER_EMAIL,password:process.env.PREPARED_PASSWORD}})).status()).toBe(200);
  const list=(slot:string)=>page.request.get('/api/v1/assessment-placements/available?pathId='+path+'&subjectId='+subject+'&slot='+slot);
  const normalTests=await list('tests'); expect(normalTests.status()).toBe(200);
  const testRows=(await normalTests.json()).items;
  expect(testRows).toEqual([expect.objectContaining({assessmentId:exam,accessAllowed:true,canStart:true})]);
  const normalTraining=await list('training'); expect(normalTraining.status()).toBe(200);
  expect((await normalTraining.json()).items).toEqual([expect.objectContaining({assessmentId:practice,accessAllowed:false})]);
  const learnerHeaders={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
  const started=await page.request.post('/api/v1/assessment-placements/'+testRows[0].placementId+'/start',{headers:learnerHeaders,data:{startKey:'mode-guard-free-exam'}});
  expect(started.status()).toBe(201);
  const directAllowed=await page.request.get('/api/v1/assessments/'+exam+'/access');
  expect((await directAllowed.json()).allowed).toBe(true);
});


test('practice feedback actual first-answer integrity and reload', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_FEEDBACK_TEST !== '1', 'local feedback fixture only');
  const path = '00000000-0000-4000-8000-000000000003';
  const subject = '00000000-0000-4000-8000-000000000004';
  const topic = '00000000-0000-0000-0000-000000000022';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const logged = page.waitForResponse(r => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await logged).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.goto('/category/' + path + '?subject=' + subject + '&tab=skills&topic=' + topic + '&content=quizzes');
  const dialog = page.getByTestId('foundation-topic-dialog');
  await expect(dialog.getByRole('heading', { name: 'تدريب الموضوع التجريبي', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'بدء التدريب: تدريب الموضوع التجريبي' }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  await expect(page.getByText('شرح تجريبي مثبت للإجابة')).toHaveCount(0);
  const saved = page.waitForResponse(r => r.url().includes('/answers/') && r.request().method() === 'PUT');
  await page.getByRole('button', { name: /لا$/ }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  const attempt = (await response.json()).attempt;
  expect(attempt.practiceFeedbackMode).toBe('after_answer');
  expect(attempt.normalMode).toBe('practice');
  await expect(page.getByText('تدريب جارٍ',{exact:true})).toBeVisible();
  expect(attempt.answers).toHaveLength(1);
  expect(attempt.answers[0]).toMatchObject({ answerLocked: true, selectedOptionIndex: 1, feedback: { isCorrect: false, correctOptionIndex: 0, explanation: 'شرح تجريبي مثبت للإجابة' } });
  expect(attempt.questions.every((question: Record<string, unknown>) => !('correctOptionIndex' in question) && !('explanation' in question))).toBe(true);
  await expect(page.getByText('إجابتك غير صحيحة')).toBeVisible();
  await expect(page.getByText('شرح تجريبي مثبت للإجابة')).toBeVisible();
  await expect(page.getByRole('button', { name: /لا$/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /نعم$/ })).toBeDisabled();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('شرح تجريبي مثبت للإجابة')).toBeVisible();
  await expect(page.getByRole('button', { name: /لا$/ })).toHaveAttribute('aria-pressed', 'true');
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({width,height:900});
    await expect(page.getByText('شرح تجريبي مثبت للإجابة')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({path: `test-results/practice-feedback-actual-${width}.png`, fullPage:true});
  }
  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('سؤال التدريب الثاني', {exact:true})).toBeVisible();
  await expect(page.getByText('شرح السؤال الثاني فقط')).toHaveCount(0);
  const second = page.waitForResponse(r => r.url().includes('/answers/') && r.request().method() === 'PUT');
  await page.getByRole('button', {name: /اختيار صحيح/}).click();
  expect((await second).status()).toBe(200);
  await expect(page.getByText('شرح السؤال الثاني فقط')).toBeVisible();
  await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  await expect(page.getByText('50%', {exact:true}).first()).toBeVisible();
  console.log('genuine practice browser: first wrong, locked/reload, second correct, one correct of two after submit');
});

test('trainer actual draft opens canonical editor and submits for review', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_STAFF_AUTHORING !== '1', 'local staff fixture only');
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#smart-login-input').fill('prepared-trainer@example.invalid');
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const logged = page.waitForResponse(r => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await logged).status()).toBe(200);
  await page.goto('/trainer-dashboard');
  await page.getByRole('button', { name:'الاختبارات والتقييمات', exact:true }).click();
  await page.getByRole('button', { name:'إنشاء اختبار / تدريب', exact:true }).click();
  const modal = page.getByRole('dialog', { name:'إنشاء اختبار تدريبي جديد' });
  await modal.locator('input[type=text]').fill('تدريب المدرب التجريبي');
  await modal.getByRole('combobox',{name:'نوع الاختبار'}).selectOption('practice');
  const created = page.waitForResponse(r => r.url().endsWith('/api/v1/assessments') && r.request().method() === 'POST');
  await modal.getByRole('button', {name:'إنشاء الاختبار', exact:true}).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { assessment } = await response.json();
  await expect(page.getByRole('heading', { name:'تعديل الاختبار', exact:true })).toBeVisible();
  await expect(page.getByRole('button', {name:'اعتماد',exact:true})).toHaveCount(0);
  const editorNav = page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'});
  await editorNav.getByRole('button',{name:'الأسئلة',exact:true}).click();
  await expect(page.getByRole('button',{name:/إضافة السؤال LIVE-Q/})).toBeVisible();
  await page.getByRole('button',{name:/إضافة السؤال LIVE-Q/}).click();
  await editorNav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await page.getByRole('combobox',{name:'التغذية الراجعة'}).selectOption('after_answer');
  const workflow=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id+'/workflow'));
  await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click();
  expect((await workflow).status()).toBe(200);
  const detail = await page.request.get('/api/v1/assessments/'+assessment.id);
  expect(detail.status()).toBe(200);
  const {assessment: saved} = await detail.json();
  expect(saved.workflowStatus).toBe('pending_review');
  expect(saved.version.normalMode).toBe('practice');
  expect(saved.version.practiceFeedbackMode).toBe('after_answer');
  expect(saved.questions).toHaveLength(1);
  expect(saved.ownerUserId).toBe(assessment.ownerUserId);
  expect(saved.isPublished).toBe(false);
  const csrf = (await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  const denied = await page.request.post('/api/v1/assessments/'+assessment.id+'/publication', {
    headers:{'X-CSRF-Token':csrf}, data:{expectedRevision:saved.revision,published:true}
  });
  expect(denied.status()).toBe(403);
  await page.context().clearCookies();
  await page.goto('/login', {waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env.PREPARED_ADMIN_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const adminLogged=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await adminLogged).status()).toBe(200);
  await page.goto('/admin-dashboard/assessments');
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'تدريب المدرب التجريبي',exact:true})});
  await expect(card).toBeVisible();
  await card.getByRole('button',{name:'فتح / تعديل'}).click();
  await expect(page.getByRole('button',{name:'اعتماد',exact:true})).toBeVisible();
  const approval=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id+'/workflow'));
  await page.getByRole('button',{name:'اعتماد',exact:true}).click();
  expect((await approval).status()).toBe(200);
  await card.getByRole('button',{name:'فتح / تعديل'}).click();
  const publication=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id+'/publication'));
  await page.getByRole('button',{name:'نشر الاختبار',exact:true}).click();
  expect((await publication).status()).toBe(200);
  const final = (await (await page.request.get('/api/v1/assessments/'+assessment.id)).json()).assessment;
  expect(final.isPublished).toBe(true);
  expect(final.workflowStatus).toBe('approved');
  expect(final.ownerUserId).toBe(assessment.ownerUserId);
  expect(final.version.practiceFeedbackMode).toBe('after_answer');
  console.log('genuine trainer+admin browser: own practice created through trainer editor, question selected, pending review, direct publish denied, admin approval and publication');
});

test('school teacher actual training authoring and scoped class publication', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SCHOOL_AUTHORING !== '1', 'isolated school fixture only');
  page.setDefaultTimeout(20000);
  const login = async (email: string) => {
    await page.context().clearCookies();
    await page.goto('/login', {waitUntil:'domcontentloaded'});
    await page.locator('#smart-login-input').fill(email);
    await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const loginResult=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
    await page.locator('#smart-login-submit').click();
    expect((await loginResult).status()).toBe(200);
  };
  const school='00000000-0000-4000-8000-000000000091';
  const subject='00000000-0000-4000-8000-000000000004';
  let title='تدريب المدرسة التجريبي';
  await page.setViewportSize({width:820,height:1180});
  await login('prepared-school-teacher@example.invalid');
  await page.goto('/school-teacher-dashboard?schoolId='+school+'&tab=assessments');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();
  await page.getByRole('button',{name:'إنشاء اختبار جديد',exact:true}).click();
  await page.getByRole('button',{name:/تدريب \/ اختبار علاجي مخصص/}).click();
  await page.getByRole('textbox',{name:'عنوان الاختبار المركب'}).fill(title);
  await expect(page.getByRole('combobox',{name:'المادة الدراسية للاختبار'})).toHaveValue(subject);
  await page.getByRole('checkbox',{name:/LIVE-Q/}).first().check();
  await expect(page.getByRole('combobox',{name:'التغذية الراجعة'})).toBeVisible();
  await page.getByRole('combobox',{name:'التغذية الراجعة'}).selectOption('after_answer');
  for (const [width,height] of [[390,844],[820,1180],[1440,900]]) {
    await page.setViewportSize({width,height});
    await expect(page.getByRole('combobox',{name:'التغذية الراجعة'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth+1)).toBe(true);
    await page.getByRole('combobox',{name:'التغذية الراجعة'}).scrollIntoViewIfNeeded();
    const saveButton=page.getByRole('button',{name:'حفظ مسودة',exact:true});
    await expect(saveButton).toBeVisible();
    expect(await saveButton.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
    await page.screenshot({path:'test-results/school-practice-authoring-'+width+'.png',fullPage:true});
  }
  const create=page.waitForResponse(r=>r.url().endsWith('/api/v1/assessments')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ مسودة',exact:true}).click();
  const createRes=await create;expect(createRes.status()).toBe(201);
  const {assessment}=await createRes.json();
  expect(assessment.version.kind).toBe('normal');
  expect(assessment.version.normalMode).toBe('practice');
  expect(assessment.version.practiceFeedbackMode).toBe('after_answer');
  expect(createRes.request().postDataJSON().schoolDraftSchoolId).toBe(school);
  const ownedList=(await (await page.request.get('/api/v1/assessments?ownedByMe=true&page=1&limit=20')).json()).items;
  expect(ownedList.find((item:{id:string})=>item.id===assessment.id).schoolDraftSchoolId).toBe(school);
  expect(assessment.isPublished).toBe(false);
  expect(assessment.isVisible).toBe(false);
  const owned=page.locator('section[aria-labelledby="teacher-owned-assessments-title"]');
  await expect(owned.getByText(title,{exact:true})).toBeVisible();
  await page.reload();
  await owned.getByRole('listitem').filter({hasText:title}).getByRole('button',{name:'تعديل المسودة',exact:true}).click();
  const editor = page.getByRole('dialog',{name:'تعديل مسودة المدرسة'});
  await expect(editor.getByRole('heading',{name:'تعديل الاختبار'})).toBeVisible();
  await expect(editor.getByRole('combobox',{name:'المادة الأساسية'}).or(editor.getByRole('combobox',{name:'مادة الاختبار'}))).toBeDisabled();
  await expect(editor.getByRole('button',{name:'محاكاة تدريبية (أقسام ومؤقت)'})).toBeDisabled();
  await expect(editor.getByRole('button',{name:'إرسال للمراجعة',exact:true})).toHaveCount(0);
  const revisedTitle=title+' بعد المراجعة';
  await editor.getByPlaceholder('مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1').fill(revisedTitle);
  await editor.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الصلاحيات والنشر'}).click();
  await expect(editor.getByRole('combobox',{name:'سياسة وصول الاختبار'})).toHaveValue('private');
  await expect(editor.getByRole('combobox',{name:'سياسة وصول الاختبار'})).toBeDisabled();
  await editor.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الإعدادات'}).click();
  for(const [width,height] of [[390,844],[820,1180],[1440,900]]) {
    await page.setViewportSize({width,height});
    await expect(editor.getByRole('button',{name:'حفظ المسودة',exact:true})).toBeVisible();
    await editor.getByRole('button',{name:'حفظ المسودة',exact:true}).scrollIntoViewIfNeeded();
    expect(await editor.getByRole('button',{name:'حفظ المسودة',exact:true}).evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
    await page.screenshot({path:'test-results/school-draft-edit-'+width+'.png',fullPage:true});
  }
  const edit=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id)&&r.request().method()==='PATCH');
  await editor.getByRole('button',{name:'حفظ المسودة',exact:true}).click();
  const editResponse=await edit;expect(editResponse.status()).toBe(200);
  const revised=(await editResponse.json()).assessment;
  expect(revised).toMatchObject({schoolDraftSchoolId:school,workflowStatus:'draft',isPublished:false,isVisible:false,version:{title:revisedTitle,accessType:'private',normalMode:'practice',practiceFeedbackMode:'after_answer'}});
  expect(revised.questions.map((q:{questionId:string,questionVersion:number})=>[q.questionId,q.questionVersion])).toEqual(assessment.questions.map((q:{questionId:string,questionVersion:number})=>[q.questionId,q.questionVersion]));
  // Reuse the valid synthetic browser token. GET /auth/csrf rotates it and would invalidate AuthProvider's cached token.
  const schoolHeaders={'X-CSRF-Token':editResponse.request().headers()['x-csrf-token']};
  const forgedEdit={...editResponse.request().postDataJSON(),expectedRevision:revised.revision,isVisible:true,version:{...revised.version,accessType:'free'}};
  expect((await page.request.patch('/api/v1/assessments/'+assessment.id,{headers:schoolHeaders,data:forgedEdit})).status()).toBe(409);
  expect((await page.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers:schoolHeaders,data:{expectedRevision:revised.revision,status:'pending_review',reviewerNotes:''}})).status()).toBe(409);
  const after=(await(await page.request.get('/api/v1/assessments/'+assessment.id)).json()).assessment;
  expect(after.revision).toBe(revised.revision);
  title=revisedTitle;
  await expect(owned.getByText(title,{exact:true})).toBeVisible();
  await owned.getByRole('listitem').filter({hasText:title}).getByRole('button',{name:'نشر للفصول',exact:true}).click();
  await page.getByLabel('فصل الإسناد التجريبي',{exact:true}).check();
  const published=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id+'/school-publication'));
  await page.getByRole('button',{name:'تأكيد النشر',exact:true}).click();
  expect((await published).status()).toBe(200);
  await expect(owned.getByText('منشور للفصول')).toBeVisible();
  await page.getByRole('button',{name:'إنشاء اختبار جديد',exact:true}).click();
  await page.getByRole('button',{name:/تدريب \/ اختبار علاجي مخصص/}).click();
  await expect(page.getByRole('combobox',{name:'التغذية الراجعة'})).toHaveValue('after_submission');
  await page.getByRole('button',{name:'إغلاق تجهيز الاختبار'}).click();
  await page.getByRole('button',{name:'إنشاء اختبار جديد',exact:true}).click();
  await page.getByRole('button',{name:/إنشاء بالمواصفات من بنك الأسئلة المعتمد/}).click();
  const normalTitle='اختبار المدرسة التجريبي';
  await page.getByRole('textbox',{name:'عنوان الاختبار المركب'}).fill(normalTitle);
  await expect(page.getByRole('combobox',{name:'التغذية الراجعة'})).toHaveCount(0);
  await page.getByRole('checkbox',{name:/LIVE-Q/}).first().check();
  const createdExam=page.waitForResponse(r=>r.url().endsWith('/api/v1/assessments')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ مسودة',exact:true}).click();
  const examRes=await createdExam;expect(examRes.status()).toBe(201);
  const normalExam=(await examRes.json()).assessment;
  expect(normalExam.version.normalMode).toBe('exam');
  expect(normalExam.version.practiceFeedbackMode).toBe('after_submission');
  const examRow=owned.getByRole('listitem').filter({hasText:normalTitle});
  await expect(examRow).toBeVisible();
  await examRow.getByRole('button',{name:'نشر للفصول',exact:true}).click();
  await page.getByLabel('فصل الإسناد التجريبي',{exact:true}).check();
  const publishedExam=page.waitForResponse(r=>r.url().endsWith('/'+normalExam.id+'/school-publication'));
  await page.getByRole('button',{name:'تأكيد النشر',exact:true}).click();
  expect((await publishedExam).status()).toBe(200);
  await login(process.env.PREPARED_OWNER_EMAIL!);
  await page.goto('/assessment-assignments');
  const card=page.getByRole('article').filter({hasText:title});
  await expect(card).toBeVisible();
  const startResponse=page.waitForResponse(r=>r.url().includes('/api/v1/assessment-assignments/')&&r.url().endsWith('/start'));
  await card.getByRole('button',{name:'ابدأ التكليف',exact:true}).click();
  const started=await startResponse;expect(started.status()).toBe(201);
  const assignmentId=started.url().split('/').at(-2)!;
  await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
  const answer=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
  await page.getByRole('button',{name:/لا$/}).click();
  const answerRes=await answer;expect(answerRes.status()).toBe(200);
  expect((await answerRes.json()).attempt.answers[0]).toMatchObject({answerLocked:true,feedback:{isCorrect:false}});
  await expect(page.getByText('إجابتك غير صحيحة')).toBeVisible();
  await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  await expect(page.getByText('0%',{exact:true}).first()).toBeVisible();
  await page.goto('/assessment-assignments');
  const normalCard=page.getByRole('article').filter({hasText:normalTitle});
  await expect(normalCard).toBeVisible();
  await normalCard.getByRole('button',{name:'ابدأ التكليف',exact:true}).click();
  await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
  const normalSave=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
  await page.getByRole('button',{name:/لا$/}).click();
  const normalSaved=await normalSave;expect(normalSaved.status()).toBe(200);
  const normalAttempt=(await normalSaved.json()).attempt;
  expect(normalAttempt.normalMode).toBe('exam');
  await expect(page.getByText('اختبار جارٍ',{exact:true})).toBeVisible();
  expect(normalAttempt.answers[0].feedback).toBeUndefined();
  expect(normalAttempt.answers[0].answerLocked).not.toBe(true);
  await expect(page.getByText('إجابتك غير صحيحة')).toHaveCount(0);
  await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  await expect(page.getByText('0%',{exact:true}).first()).toBeVisible();
  await login(process.env.PREPARED_OTHER_EMAIL!);
  const mine=page.waitForResponse(r=>r.url().includes('/api/v1/assessment-assignments/mine?'));
  await page.goto('/assessment-assignments');
  const mineResponse=await mine;expect(mineResponse.status()).toBe(200);
  expect((await mineResponse.json()).items).not.toEqual(expect.arrayContaining([expect.objectContaining({assignmentId})]));
  await expect(page.getByText(title,{exact:true})).toHaveCount(0);
  const csrf=(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  const denied=await page.request.post('/api/v1/assessment-assignments/'+assignmentId+'/start',{headers:{'X-CSRF-Token':csrf},data:{startKey:'unassigned-other-school'}});
  expect([403,404]).toContain(denied.status());
  console.log('genuine school teacher browser: scoped practice and exam drafts, class publication, distinct feedback, other student excluded; private draft reopened and edited safely');
});

test('full timed mock structure draft validation and publication actual', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_FULL_MOCK_PROFILE !== '1','isolated synthetic full mock fixture only');
  page.setDefaultTimeout(20000);
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env.PREPARED_ADMIN_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const logged=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
  await page.goto('/admin-dashboard/assessments');
  await page.getByRole('button',{name:'اختبار جديد',exact:true}).click();
  await page.getByPlaceholder('مثال: EXAM-TAH-PHYS-01 أو MOCK-QUD-01').fill('LIVE-FULL-MOCK');
  await page.getByPlaceholder('مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1').fill('محاكاة زمنية تجريبية كاملة');
  await page.getByRole('combobox',{name:'مسار الاختبار'}).selectOption('00000000-0000-4000-8000-000000000003');
  const nav=page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'});
  await nav.getByRole('button',{name:'الأقسام والمؤقت',exact:true}).click();
  await page.getByRole('button',{name:'محاكاة زمنية كاملة للقدرات (120 سؤالًا)',exact:true}).click();
  await expect(page.getByPlaceholder('عنوان القسم...')).toHaveCount(5);
  await expect(page.getByText(/قبل الاعتماد والنشر: أكمل 24 سؤالًا لكل قسم/)).toBeVisible();
  await page.screenshot({path:'test-results/full-mock-empty-structure.png',fullPage:true});
  const generateSection=async(section:number)=>{
    await nav.getByRole('button',{name:'الأسئلة',exact:true}).click();
    await page.getByLabel('مادة البحث في بنك الأسئلة').selectOption('00000000-0000-4000-8000-000000000004');
    if(!(await page.getByRole('combobox',{name:'عدد الأسئلة المطلوب'}).isVisible())) await page.getByRole('button',{name:'التوليد التلقائي للأسئلة من البنك'}).click();
    await page.getByRole('combobox',{name:'عدد الأسئلة المطلوب'}).selectOption('24');
    await page.getByText('تعيين للقسم',{exact:true}).locator('..').locator('select').selectOption({label:'القسم '+section});
    await page.getByRole('button',{name:'بدء التوليد والإضافة الآن'}).click();
    await expect(page.getByText('إجمالي الأسئلة في الاختبار حالياً: '+(section*24)+' سؤال',{exact:false})).toBeVisible();
  };
  await generateSection(1);
  const saved=page.waitForResponse(r=>r.url().endsWith('/api/v1/assessments')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
  const savedRes=await saved;expect(savedRes.status()).toBe(201);
  const {assessment}=await savedRes.json();
  expect(assessment.version.presentation.mockStructureProfile).toBe('qudrat_full_120');
  expect(assessment.questions).toHaveLength(24);
  const csrf=(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  const refused=await page.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers:{'X-CSRF-Token':csrf},data:{expectedRevision:assessment.revision,status:'pending_review',reviewerNotes:''}});
  expect(refused.status()).toBe(409);expect((await refused.json()).message).toContain('120 سؤالًا');
  const wrongRevision=await page.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers:{'X-CSRF-Token':csrf},data:{expectedRevision:assessment.revision+1,status:'pending_review',reviewerNotes:''}});
  expect(wrongRevision.status()).toBe(409);
  await page.reload({waitUntil:'domcontentloaded'});
  const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:'محاكاة زمنية تجريبية كاملة',exact:true})});
  await expect(card).toBeVisible();await card.getByRole('button',{name:'فتح / تعديل'}).click();
  for(let i=2;i<=5;i++) await generateSection(i);
  await nav.getByRole('button',{name:'الأقسام والمؤقت',exact:true}).click();
  await expect(page.getByText(/اكتمل الهيكل الزمني والأسئلة/)).toBeVisible();
  await page.screenshot({path:'test-results/full-mock-completed-structure.png',fullPage:true});
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  const published=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id+'/publication')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ ونشر الاختبار الآن',exact:true}).click();
  expect((await published).status()).toBe(200);
  const detail=(await (await page.request.get('/api/v1/assessments/'+assessment.id)).json()).assessment;
  expect(detail.isPublished).toBe(true);expect(detail.questions).toHaveLength(120);
  expect(detail.version.timeLimitSeconds).toBe(7500);
  for(const section of detail.sections){expect(section.timeLimitSeconds).toBe(1500);expect(section.strictLock).toBe(true);expect(detail.questions.filter((q:{sectionId:string})=>q.sectionId===section.id)).toHaveLength(24);}
  await page.context().clearCookies();
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const studentLogged=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await studentLogged).status()).toBe(200);
  await page.goto('/category/00000000-0000-4000-8000-000000000003?tab=mock-exams');
  const catalogHeading=page.getByRole('heading',{name:'محاكاة زمنية تجريبية كاملة',exact:true});
  await expect(catalogHeading).toBeVisible();
  const mockCard=catalogHeading.locator('../../..');
  await expect(mockCard.getByText('120 سؤال',{exact:true})).toBeVisible();
  await expect(mockCard.getByText('5 أقسام',{exact:true})).toBeVisible();
  await expect(mockCard.getByText('125 دقيقة',{exact:true})).toBeVisible();
  const startResponse=page.waitForResponse(r=>r.url().endsWith('/assessments/'+assessment.id+'/attempts')&&r.request().method()==='POST');
  await mockCard.getByRole('button',{name:'ابدأ الاختبار',exact:true}).click();
  const started=await startResponse;expect(started.status()).toBe(201);
  const {attempt}=await started.json();
  expect(attempt.totalQuestions).toBe(120);expect(attempt.questions).toHaveLength(24);expect(attempt.sections).toHaveLength(5);
  await expect(page.getByText('اختبار محاكي جارٍ',{exact:true})).toBeVisible();
  for(const [width,height] of [[390,844],[820,1180],[1440,900]]){
    await page.setViewportSize({width,height});
    await expect(page.getByRole('navigation',{name:'لوحة الأسئلة'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:'test-results/full-mock-learner-'+width+'.png',fullPage:true});
  }
  const attempted=new Set<string>();
  const questionBoard=page.getByRole('navigation',{name:'لوحة الأسئلة'});
  const expectCurrent=(index:number)=>expect(questionBoard.getByRole('button',{name:String(index),exact:true})).toHaveAttribute('aria-current','step');
  for(let section=0;section<5;section++){
    await expectCurrent(1);
    const current=(await (await page.request.get('/api/v1/assessment-attempts/'+attempt.id)).json()).attempt;
    expect(current.questions).toHaveLength(24);
    for(const q of current.questions){expect(attempted.has(q.id)).toBe(false);attempted.add(q.id);}
    if(current.questions[0].id==='00000000-0000-0000-0000-000000000005'){
      await page.getByRole('navigation',{name:'لوحة الأسئلة'}).getByRole('button',{name:'2',exact:true}).click();
      await expectCurrent(2);
    }
    const answer=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
    await page.getByRole('group',{name:'الاختيارات'}).locator('button[aria-pressed]').first().click();
    expect((await answer).status()).toBe(200);
    await page.getByRole('navigation',{name:'لوحة الأسئلة'}).getByRole('button',{name:'24',exact:true}).click();
    await expectCurrent(24);
    await page.getByRole('button',{name:'إنهاء القسم والانتقال',exact:true}).click();
    await page.getByRole('button',{name:'تأكيد الانتقال',exact:true}).click();
    if(section<4) await expectCurrent(1);
  }
  expect(attempted.size).toBe(120);
  await expect(page.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
  const result=(await (await page.request.get('/api/v1/assessment-attempts/'+attempt.id+'/result')).json()).result;
  expect(result).toMatchObject({totalQuestions:120,correctAnswers:5,unanswered:115});
  expect(result.score).toBeCloseTo(100*5/120,2);
  const review=(await(await page.request.get('/api/v1/assessment-attempts/'+attempt.id+'/review')).json()).detail;
  expect(review.skillAnalysis.items).toEqual(expect.arrayContaining([expect.objectContaining({skillId:'00000000-0000-0000-0000-000000000021',questionCount:1,answeredCount:0,correctCount:0,status:'insufficient'})]));
  await expect(page.getByText('مهارات بأدلة غير كافية',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:/خطة تحسين لمهارة/})).toHaveCount(0);
  await expect(page.locator('#root').getByText('نقاط المحاكي',{exact:true})).toBeVisible();
  await expect(page.getByText('4.2%',{exact:true}).first()).toBeVisible();
  for(const [width,height] of [[390,844],[820,1180],[1440,900]]){
    await page.setViewportSize({width,height});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.screenshot({path:'test-results/full-mock-result-'+width+'.png',fullPage:true});
  }
  console.log('genuine full timed mock browser: incomplete review denied, exact 120 question 5x24 block structured simulation published and learner completed all five locked blocks, unanswered skill not diagnosed');
});

test('subject scoped trainer explicitly selects only assigned path and subject, reopens draft', async({page})=>{
  test.skip(process.env.PREPARED_QUIZ_LIVE!=='1'||process.env.PREPARED_TRAINER_SCOPE_CHOICES!=='1','isolated subject-only trainer');
  page.setDefaultTimeout(20000);
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill('prepared-subject-trainer@example.invalid');
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const logged=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
  await page.goto('/trainer-dashboard');
  await page.getByRole('button',{name:'الاختبارات والتقييمات',exact:true}).click();
  await page.getByRole('button',{name:'إنشاء اختبار / تدريب',exact:true}).click();
  const modal=page.getByRole('dialog',{name:'إنشاء اختبار تدريبي جديد'});
  await expect(modal.getByRole('combobox',{name:'مسار الاختبار'})).toBeVisible();
  const paths=modal.getByRole('combobox',{name:'مسار الاختبار'});
  const subjects=modal.getByRole('combobox',{name:'مادة الاختبار'});
  await expect(paths).toHaveValue('00000000-0000-4000-8000-000000000301');
  await expect(paths.getByRole('option')).toHaveText(['اختر المسار','مسار الإسناد الثاني']);
  await expect(subjects).toHaveValue('00000000-0000-4000-8000-000000000302');
  await expect(subjects.getByRole('option')).toHaveText(['اختر المادة','مادة الإسناد فقط']);
  await expect(modal.getByRole('combobox',{name:'نوع الاختبار'}).getByRole('option',{name:'محاكي'})).toHaveAttribute('disabled','');
  await modal.getByRole('textbox',{name:'عنوان الاختبار'}).fill('تدريب الإسناد المحدد');
  await modal.getByRole('combobox',{name:'نوع الاختبار'}).selectOption('practice');
  for(const [width,height] of [[390,844],[820,1180],[1440,900]]){
    await page.setViewportSize({width,height});
    const save=modal.getByRole('button',{name:'إنشاء الاختبار',exact:true});
    expect(await save.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=window.innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
    await page.screenshot({path:'test-results/trainer-assessment-scope-'+width+'.png',fullPage:true});
  }
  const request=page.waitForResponse(r=>r.url().endsWith('/api/v1/assessments')&&r.request().method()==='POST');
  await modal.getByRole('button',{name:'إنشاء الاختبار',exact:true}).click();
  const created=await request;expect(created.status()).toBe(201);
  const {assessment}=await created.json();
  expect(assessment.version).toMatchObject({pathId:'00000000-0000-4000-8000-000000000301',subjectId:'00000000-0000-4000-8000-000000000302',normalMode:'practice'});
  await expect(page.getByRole('heading',{name:'تعديل الاختبار',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'العودة لمركز الاختبارات'}).click();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'الاختبارات والتقييمات',exact:true}).click();
  await page.getByRole('button',{name:'تعديل تدريب الإسناد المحدد',exact:true}).click();
  await expect(page.getByRole('heading',{name:'تعديل الاختبار',exact:true})).toBeVisible();
  const nav=page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'});
  await nav.getByRole('button',{name:'الأسئلة',exact:true}).click();
  await page.getByRole('button',{name:'إضافة السؤال LIVE-SCOPE-Q',exact:true}).click();
  const workflow=page.waitForResponse(r=>r.url().endsWith('/'+assessment.id+'/workflow'));
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click();
  expect((await workflow).status()).toBe(200);
  const final=(await(await page.request.get('/api/v1/assessments/'+assessment.id)).json()).assessment;
  expect(final.workflowStatus).toBe('pending_review');
  expect(final.questions).toHaveLength(1);
  console.log('genuine subject-only trainer browser: exact eligible scope, mock disabled, draft reopened and submitted');
});

test('bank surface actual selection rejects a stale hidden bank and preserves canonical membership', async ({ page, browser }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_BANK_FILTERS !== '1', 'isolated bank visibility fixture only');
  const path = '00000000-0000-4000-8000-000000000003';
  const subject = '00000000-0000-4000-8000-000000000004';
  const otherSubject = '00000000-0000-0000-0000-000000000007';
  const question = '00000000-0000-0000-0000-000000000005';
  const otherQuestion = '00000000-0000-0000-0000-000000000008';
  const adminContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    await admin.goto('/login', { waitUntil: 'domcontentloaded' });
    await admin.locator('#smart-login-input').fill(process.env.PREPARED_ADMIN_EMAIL!);
    await admin.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const logged = admin.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
    await admin.locator('#smart-login-submit').click();
    expect((await logged).status()).toBe(200);
    const csrf = (await (await admin.request.get('/api/v1/auth/csrf')).json()).csrfToken;
    const headers = { 'X-CSRF-Token': csrf };
    const red = { pathId: path, subjectId: subject, name: 'الأقسام الحمراء التجريبية', color: 'red', showPractice: true, showSkills: false, showExams: false, showMocks: false };
    const blue = { ...red, name: 'الأقسام الزرقاء التجريبية', color: 'blue', showExams: true, showMocks: true };
    const tahsili = { ...red, subjectId: otherSubject, name: 'تجميعات تحصيلي 26 التجريبية', color: 'green', showPractice: false, showMocks: true };
    async function createBank(data: typeof red) {
      const r = await admin.request.post('/api/v1/questions/collections', { data, headers });
      expect(r.status(), await r.text()).toBe(200);
      return (await r.json()).item.id as string;
    }
    const redId = await createBank(red);
    const blueId = await createBank(blue);
    const tahsiliId = await createBank(tahsili);
    for (const [bankId, questionId] of [[redId, question], [blueId, question], [tahsiliId, otherQuestion]]) {
      const r = await admin.request.post('/api/v1/questions/collections/' + bankId + '/members', { headers, data: { questionIds: [questionId], operation: 'add' } });
      expect(r.status(), await r.text()).toBe(200);
      expect((await r.json()).changed).toBe(1);
      const again = await admin.request.post('/api/v1/questions/collections/' + bankId + '/members', { headers, data: { questionIds: [questionId], operation: 'add' } });
      expect(again.status()).toBe(200);
      expect((await again.json()).changed).toBe(0);
    }
    const cross = await admin.request.post('/api/v1/questions/collections/' + redId + '/members', { headers, data: { questionIds: [otherQuestion], operation: 'add' } });
    expect(cross.status()).toBe(409);
    const stored = await admin.request.get('/api/v1/questions/' + question + '/collections');
    expect(stored.status(), await stored.text()).toBe(200);
    expect((await stored.json()).collectionIds.sort()).toEqual([redId, blueId].sort());

    async function publish(code: string, title: string, mode: string, bankIds: string[]) {
      const isMock = mode === 'mock';
      const first = crypto.randomUUID(), second = crypto.randomUUID();
      const payload = {
        code, ownerType:'platform', isVisible:true,
        version:{title,pathId:path,subjectId:isMock?'':subject,accessType:'free',kind:isMock?'mock':'normal',normalMode:isMock?'':mode,
          optionLayout:'auto', passingScore:50,maxAttempts:5,showResultsReport:true,showAnswers:true,showExplanations:true,allowQuestionReview:true,
          presentation:{questionBankCollectionIds:bankIds},
          ...(isMock?{mockCategory:'qudrat',mockPresentationMode:'flexible',mockStrictSectionLock:false,mockTargetScore:80}:{})},
        sections:isMock?[{id:first,title:'قسم أ',subjectId:subject,domain:'quantitative',sortOrder:1},{id:second,title:'قسم ب',subjectId:otherSubject,domain:'verbal',sortOrder:2}]:[],
        questions:isMock?[{questionId:question,questionVersion:1,sectionId:first,sortOrder:1,points:1},{questionId:otherQuestion,questionVersion:1,sectionId:second,sortOrder:2,points:1}]:[{questionId:question,questionVersion:1,sortOrder:1,points:1}],
      };
      const created = await admin.request.post('/api/v1/assessments',{headers,data:payload});
      expect(created.status(),await created.text()).toBe(201);
      let assessment=(await created.json()).assessment;
      for (const status of ['pending_review','approved']) {
        const r=await admin.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers,data:{expectedRevision:assessment.revision,status,reviewerNotes:''}});
        expect(r.status(),await r.text()).toBe(200); assessment=(await r.json()).assessment;
      }
      const pub=await admin.request.post('/api/v1/assessments/'+assessment.id+'/publication',{headers,data:{expectedRevision:assessment.revision,published:true}});
      expect(pub.status(),await pub.text()).toBe(200);
      return assessment.id as string;
    }
    const practiceId = await publish('BANK-PRACTICE','تدريب أحمر تجريبي','practice',[redId]);
    const examId = await publish('BANK-EXAM','اختبار أزرق تجريبي','exam',[blueId]);
    const mockId = await publish('BANK-MOCK','محاكي مجموعتين تجريبي','mock',[blueId,tahsiliId]);
    for (const [assessmentId,slot] of [[practiceId,'training'],[examId,'tests']]) {
      const r=await admin.request.post('/api/v1/assessments/'+assessmentId+'/placements',{headers,data:{pathId:path,subjectId:subject,slot,accessType:'free',isVisible:true}});
      expect(r.status(),await r.text()).toBe(201);
    }

    await learnerGridLogin(page);
    async function catalog(surface: string, subjectId = subject) {
      const r = await page.request.get('/api/v1/questions/collection-catalog?' + new URLSearchParams({pathId:path,subjectId,surface}));
      expect(r.status(), await r.text()).toBe(200);
      return (await r.json()).items.map((b: {id: string})=>b.id).sort();
    }
    expect(await catalog('training')).toEqual([blueId, redId].sort());
    expect(await catalog('skills')).toEqual([]);
    expect(await catalog('tests')).toEqual([blueId]);
    expect(await catalog('mocks', '')).toEqual([blueId,tahsiliId].sort());
    expect(await catalog('training',otherSubject)).toEqual([]);
    async function placements(slot: string,bank: string) {
      const r=await page.request.get('/api/v1/assessment-placements/available?'+new URLSearchParams({pathId:path,subjectId:subject,slot,collectionId:bank}));
      expect(r.status(),await r.text()).toBe(200);
      return (await r.json()).items.map((x:{assessmentId:string})=>x.assessmentId);
    }
    expect(await placements('training',redId)).toEqual([practiceId]);
    expect(await placements('training',blueId)).toEqual([]);
    expect(await placements('tests',blueId)).toEqual([examId]);
    expect(await placements('tests',redId)).toEqual([]);
    const foundation = await page.request.get('/api/v1/assessment-placements/available?'+new URLSearchParams({pathId:path,subjectId:subject,slot:'foundation',topicId:'00000000-0000-0000-0000-000000000022',collectionId:blueId}));
    expect(foundation.status()).toBe(200);
    expect((await foundation.json()).items).toEqual([]);
    const publicMocks = await page.request.get('/api/v1/public/mock-exams');
    expect(publicMocks.status(),await publicMocks.text()).toBe(200);
    const taggedMock=(await publicMocks.json()).mocks.find((m:{id:string})=>m.id===mockId);
    expect(taggedMock.banks.map((b:{id:string})=>b.id).sort()).toEqual([blueId,tahsiliId].sort());

    await page.goto('/learning?'+new URLSearchParams({pathId:path,subjectId:subject,tab:'questions'}),{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:red.name,exact:true}).click();
    await expect(page.getByRole('heading',{name:/تدريب أحمر تجريبي/})).toBeVisible();
    await page.getByRole('button',{name:blue.name,exact:true}).click();
    await expect(page.getByRole('heading',{name:/تدريب أحمر تجريبي/})).toHaveCount(0);
    await page.goto('/learning?'+new URLSearchParams({pathId:path,subjectId:subject,tab:'exams'}),{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:blue.name,exact:true}).click();
    await expect(page.getByRole('heading',{name:/اختبار أزرق تجريبي/})).toBeVisible();
    await expect(page.getByRole('button',{name:red.name,exact:true})).toHaveCount(0);
    await page.goto('/category/'+path+'?tab=mock-exams',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:tahsili.name,exact:true}).click();
    await expect(page.getByRole('heading',{name:/محاكي مجموعتين تجريبي/})).toBeVisible();
    await expect(page.getByRole('heading',{name:/محاكي قسمين/})).toHaveCount(0);
    console.log('genuine bank placement browser: independent training and exam filters; mock with two named banks; foundation bank filter does not implicitly classify legacy placement');
    console.log('genuine bank HTTP: red and blue same canonical question, idempotent membership, cross-subject denied, training/tests/mocks/skills independent');

    const url = '/quiz?' + new URLSearchParams({mode:'self',pathId:path,subjectId:subject});
    await page.goto(url, {waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:red.name,exact:true}).click();
    await page.getByRole('spinbutton',{name:'عدد الأسئلة'}).fill('1');
    const skillsCatalog = page.waitForResponse(r => r.url().includes('/collection-catalog') && r.url().includes('surface=skills'));
    await page.getByLabel('مهارة فرعية تجريبية', {exact:true}).check();
    expect((await skillsCatalog).status()).toBe(200);
    await expect(page.getByRole('button',{name:red.name,exact:true})).toHaveCount(0);
    const start = page.getByRole('button',{name:'ابدأ الاختبار الذاتي الآن',exact:true});
    const clear = page.getByRole('button',{name:'إلغاء اختيار البنك',exact:true});
    if (!(await clear.isVisible())) {
      const request = page.waitForResponse(r => r.url().endsWith('/assessment-attempts/self') && r.request().method() === 'POST');
      await start.click();
      const response = await request;
      const payload = response.request().postDataJSON();
      throw new Error('RED actual hidden bank request: status=' + response.status() + ' collection retained=' + (payload.collectionId===redId) + ' surface=' + payload.collectionSurface);
    }
    await expect(start).toBeDisabled();
    await clear.click();
    await expect(start).toBeEnabled();
    await expect(page.getByRole('spinbutton',{name:'عدد الأسئلة'})).toHaveValue('5');

    const toggled = await admin.request.put('/api/v1/questions/collections/' + blueId, {headers, data:{...blue,showSkills:true}});
    expect(toggled.status(), await toggled.text()).toBe(200);
    expect(await catalog('skills')).toEqual([blueId]);
    expect(await catalog('training')).toEqual([blueId,redId].sort());
    expect(await catalog('tests')).toEqual([blueId]);
    await page.goto(url, {waitUntil:'domcontentloaded'});
    await page.getByLabel('مهارة فرعية تجريبية',{exact:true}).check();
    await page.getByRole('button',{name:blue.name,exact:true}).click();
    await page.getByRole('spinbutton',{name:'عدد الأسئلة'}).fill('1');
    const started = page.waitForResponse(r => r.url().endsWith('/assessment-attempts/self') && r.request().method() === 'POST');
    await start.click();
    const response = await started;
    expect(response.status(),await response.text()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({collectionId:blueId,collectionSurface:'skills',questionCount:1});
    await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
    console.log('genuine bank browser: stale training bank cleared explicitly, exact skills-visible blue bank actual question opened');
  } finally {
    await adminContext.close();
  }
});

test('course bank actual canonical Blue assessment reuse', async ({page,browser}) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_COURSE_PROGRESS !== '1' || process.env.PREPARED_COURSE_BANK_REUSE !== '1','isolated course bank fixture only');
  const pathId='00000000-0000-4000-8000-000000000003',subjectId='00000000-0000-4000-8000-000000000004';
  const questionId='00000000-0000-0000-0000-000000000005',courseId='00000000-0000-0000-0000-000000000031',lessonId='00000000-0000-0000-0000-000000000033';
  const destination='/learning/courses/'+courseId+'?lesson='+lessonId;
  const title='اختبار الدورة من البنك الأزرق';
  const adminContext=await browser.newContext();
  try {
    const admin=await adminContext.newPage();
    await admin.goto('/login',{waitUntil:'domcontentloaded'});
    await admin.locator('#smart-login-input').fill(process.env.PREPARED_ADMIN_EMAIL!);
    await admin.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const logged=admin.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await admin.locator('#smart-login-submit').click();
    expect((await logged).status()).toBe(200);
    const headers={'X-CSRF-Token':(await (await admin.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const bank=await admin.request.post('/api/v1/questions/collections',{headers,data:{pathId,subjectId,name:'البنك الأزرق للدورة التجريبية',color:'blue',showPractice:true,showSkills:true,showExams:true,showMocks:false}});
    expect(bank.status(),await bank.text()).toBe(200);
    const bankId=(await bank.json()).item.id;
    const membership=await admin.request.post('/api/v1/questions/collections/'+bankId+'/members',{headers,data:{questionIds:[questionId],operation:'add'}});
    expect(membership.status(),await membership.text()).toBe(200);
    expect((await membership.json()).changed).toBe(1);
    const created=await admin.request.post('/api/v1/assessments',{headers,data:{code:'LIVE-COURSE-BLUE-BANK',ownerType:'platform',isVisible:true,version:{title,pathId,subjectId,kind:'normal',normalMode:'exam',accessType:'free',optionLayout:'auto',passingScore:50,maxAttempts:5,showResultsReport:true,showAnswers:true,allowQuestionReview:true,presentation:{questionBankCollectionIds:[bankId]}},questions:[{questionId,questionVersion:1,sortOrder:1,points:1}]}});
    expect(created.status(),await created.text()).toBe(201);
    let assessment=(await created.json()).assessment;
    for(const status of ['pending_review','approved']){
      const wf=await admin.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers,data:{expectedRevision:assessment.revision,status,reviewerNotes:''}});
      expect(wf.status(),await wf.text()).toBe(200);
      assessment=(await wf.json()).assessment;
    }
    const publication=await admin.request.post('/api/v1/assessments/'+assessment.id+'/publication',{headers,data:{expectedRevision:assessment.revision,published:true}});
    expect(publication.status(),await publication.text()).toBe(200);
    const published=(await publication.json()).assessment;
    expect(published.publishedVersion).toBe(1);
    const placement=await admin.request.post('/api/v1/assessments/'+assessment.id+'/placements',{headers,data:{expectedPublishedVersion:published.publishedVersion,pathId,subjectId,slot:'course',courseId,lessonId,accessType:'free',isVisible:true}});
    expect(placement.status(),await placement.text()).toBe(201);
    const placementId=(await placement.json()).placement.id;
    await learnerGridLogin(page);
    await page.goto(destination,{waitUntil:'domcontentloaded'});
    await expect(page.getByText('محتوى الدرس الأول')).toBeVisible();
    const card=page.getByRole('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
    await expect(card).toBeVisible();
    const started=page.waitForResponse(r=>r.url().endsWith('/assessment-placements/'+placementId+'/start')&&r.request().method()==='POST');
    await card.getByRole('button',{name:'بدء الاختبار',exact:true}).click();
    const response=await started;
    expect([200,201]).toContain(response.status());
    const attempt=(await response.json()).attempt;
    expect(attempt.assessmentId).toBe(assessment.id);
    expect(attempt.questions).toEqual([expect.objectContaining({id:questionId,version:1})]);
    await expect(page.getByRole('heading',{name:'سؤال تجريبي'})).toBeVisible();
    await expect(page.getByRole('link',{name:'العودة إلى الدرس'})).toHaveAttribute('href',destination);
    await page.getByRole('button',{name:'أ نعم',exact:true}).click();
    await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
    await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
    await expect(page.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await expect(page.getByRole('link',{name:'العودة إلى الدرس'})).toHaveAttribute('href',destination);
    await page.getByRole('link',{name:'العودة إلى الدرس'}).click();
    await expect(page.getByText('محتوى الدرس الأول')).toBeVisible();
    await expect(card).toBeVisible();
    console.log('genuine course bank browser: existing Blue canonical question v1 in published course placement, submitted and returned to original lesson');
  } finally { await adminContext.close(); }
});


test('Student report scope, evidence copy and remedial controls on real Go and PostgreSQL', async ({ page }, testInfo) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_FOLLOWUP !== '1', 'requires isolated three-answer learner evidence fixture');
  test.setTimeout(120_000);
  const path='00000000-0000-4000-8000-000000000003', sub='00000000-0000-4000-8000-000000000004', other='00000000-0000-0000-0000-000000000007';
  const topic='00000000-0000-0000-0000-000000000022';
  const errors: string[]=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const auth=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await auth).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.goto('/assessments/'+process.env.PREPARED_ASSESSMENT_ID+'/start');
  await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
  for(let i=0;i<3;i++){
    const saved=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
    await page.getByRole('button',{name:/لا$/}).click();expect((await saved).status()).toBe(200);
    if(i<2)await page.getByRole('button',{name:'التالي',exact:true}).click();
  }
  await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  await expect(page.getByText('درجتك',{exact:true}).locator('..').getByText('0%',{exact:true})).toBeVisible();
  await page.goto('/dashboard');
  const overviewCard=page.getByTestId('overview-active-path-card-'+path);
  await expect(overviewCard).toContainText('الإنجاز غير متاح');
  await expect(overviewCard.getByRole('progressbar')).toHaveCount(0);
  await page.getByRole('link',{name:'تقاريري',exact:true}).click();
  await expect(page.getByRole('heading',{name:'تقارير الأداء'})).toBeVisible();
  await expect(page.getByText('حدد مسارًا لعرض تفاصيل الإتقان والجاهزية الحالية.')).toBeVisible();
  await page.getByLabel('مسار التقرير').selectOption(path);
  await page.getByLabel('مادة التقرير').selectOption(sub);
  await expect(page.getByRole('button',{name:'تفاصيل وحجز'})).toBeVisible();
  const readiness=await page.request.get('/api/v1/mastery/readiness?pathId='+path+'&subjectId='+sub);
  expect(readiness.status()).toBe(200);
  // MEAS v2 denominator is every skill in scope (fixture subject has
  // LIVE-MAIN, LIVE-SUB and LIVE-RETAG), including skills with no evidence.
  const readinessBody=(await readiness.json()).readiness;
  expect(readinessBody).toMatchObject({mastery:0,reliableSkills:1,totalSkills:3,totalEvidence:3});
  expect(readinessBody.policyVersion).toBeTruthy();
  expect(Number.isNaN(Date.parse(readinessBody.evaluatedAt))).toBe(false);
  await expect(page.getByText('مهارات بأدلة كافية للقياس: 1 من 3 مهارة',{exact:true})).toBeVisible();
  await expect(page.getByText(/الجاهزية الحالية:.*متقنة/)).toHaveCount(0);
  await page.getByRole('button',{name:'هذا الشهر'}).click();
  const custom=page.getByRole('button',{name:'فترة مخصصة'});
  await custom.click();
  await expect(custom).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('بداية فترة التقرير')).toBeFocused();
  await page.getByRole('button',{name:'كل الفترات'}).click();
  await expect(custom).toHaveAttribute('aria-pressed','false');
  await expect(page.getByRole('button',{name:'تفاصيل وحجز'})).toBeVisible();
  await page.getByRole('button',{name:'معاينة الطباعة / PDF'}).click();
  await expect(page.getByRole('dialog',{name:'تقرير الأداء التوثيقي للطالب'})).toBeVisible();
  await page.getByRole('button',{name:'إغلاق معاينة الطباعة'}).click();
  await expect(page.getByRole('dialog',{name:'تقرير الأداء التوثيقي للطالب'})).toHaveCount(0);
  await page.getByRole('button',{name:'تفاصيل وحجز'}).click();
  const panel=page.getByTestId('student-selected-skill-panel');
  await expect(panel).toBeVisible();
  const category='/category/'+path+'?subject='+sub;
  await expect(panel.getByRole('link',{name:'فتح موضوع التأسيس'})).toHaveAttribute('href',category+'&tab=skills&topic='+topic);
  await expect(panel.getByRole('link',{name:'تدريبات المادة'})).toHaveAttribute('href',category+'&tab=questions');
  await expect(panel.getByRole('link',{name:'اختبارات المادة لإعادة القياس'})).toHaveAttribute('href',category+'&tab=tests');
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:1000});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:testInfo.outputPath('report-skill-'+width+'.png'),fullPage:true});
  }
  const changedOverview=page.waitForResponse(r=>r.url().includes('/api/v1/reports/overview?')&&r.url().includes('subjectId='+other));
  const changedProgress=page.waitForResponse(r=>r.url().includes('/api/v1/mastery/progress?')&&r.url().includes('subjectId='+other));
  await page.getByLabel('مادة التقرير').selectOption(other);
  const scoped=await changedOverview;
  expect(scoped.status()).toBe(200);
  expect(new URL(scoped.url()).searchParams.has('skillId')).toBe(false);
  const empty=await changedProgress;expect(empty.status()).toBe(200);
  expect((await empty.json()).items??[]).toEqual([]);
  // Scope past the print-preview duplicate of the same empty-state copy.
  await expect(page.getByRole('status').filter({hasText:'لا توجد نتائج في النطاق الحالي.'})).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('skillId')).toBe(false);
  await page.reload();
  await expect(page.getByLabel('مادة التقرير')).toHaveValue(other);
  const invalidPath='00000000-0000-4000-8000-000000009999';
  const invalidRequests:string[]=[];
  page.on('request',request=>{
    const url=new URL(request.url());
    if((url.pathname.startsWith('/api/v1/reports/')||url.pathname.startsWith('/api/v1/mastery/'))&&url.searchParams.get('pathId')===invalidPath)invalidRequests.push(url.pathname);
  });
  await page.goto('/dashboard?tab=reports&pathId='+invalidPath+'&subjectId='+sub+'&skillId=00000000-0000-0000-0000-000000000021');
  await expect(page.getByText(/المسار أو المادة المطلوبة غير متاحة/)).toBeVisible();
  await expect(page.getByLabel('مسار التقرير')).toHaveValue('');
  expect(invalidRequests).toEqual([]);
  await page.getByLabel('مسار التقرير').selectOption(path);
  await page.getByLabel('مادة التقرير').selectOption(sub);
  await page.getByRole('button',{name:'تفاصيل وحجز'}).click();
  await expect(panel).toBeVisible();
  await panel.getByRole('link',{name:'فتح موضوع التأسيس'}).click();
  await expect(page).toHaveURL(category+'&tab=skills&topic='+topic);
  const dialog=page.getByTestId('foundation-topic-dialog');
  await dialog.getByRole('button',{name:'التدريبات القصيرة'}).click();
  await expect(dialog.getByRole('button',{name:'بدء التدريب: تدريب الموضوع التجريبي'})).toBeVisible();
  expect(errors).toEqual([]);
  console.log('genuine student reports: three wrong answers correctly measured, custom dates, empty foreign subject, scope persistence and exact foundation practice');
});

test('prepared quiz resume actual budget and live attempt', async ({ page }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1', 'requires isolated Go and PostgreSQL');
  test.setTimeout(600_000);
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  const password = process.env.PREPARED_PASSWORD!;
  const login = async (email: string) => {
    await page.context().clearCookies();
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('#smart-login-input').fill(email);
    await page.locator('#smart-login-password').fill(password);
    const response = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
    await page.locator('#smart-login-submit').click();
    expect((await response).status()).toBe(200);
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  };
  await login(process.env.PREPARED_ADMIN_EMAIL!);
  await page.goto('/tests/e2e/fixtures/assessment-save-workflow.html?live=1', { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('مثال: EXAM-TAH-PHYS-01 أو MOCK-QUD-01').fill('LIVE-RESUME');
  await page.getByPlaceholder('مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1').fill('اختبار الاستكمال الجاهز');
  await page.getByRole('navigation', { name: 'أقسام منشئ الاختبارات' }).getByRole('button', { name: 'الأسئلة', exact: true }).click();
  await page.getByRole('button', { name: 'إضافة السؤال LIVE-Q' }).click();
  await page.getByRole('navigation', { name: 'أقسام منشئ الاختبارات' }).getByRole('button', { name: 'الإعدادات', exact: true }).click();
  await page.locator('label').filter({ hasText: 'الحد الأقصى للمحاولات' }).locator('..').locator('input').fill('2');
  const published = page.waitForResponse(response => response.url().includes('/publication') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'حفظ ونشر الاختبار الآن' }).click();
  const publication = await published;
  expect(publication.status()).toBe(200);
  const id = (await publication.json()).assessment.id;
  await page.goto(`/tests/e2e/fixtures/prepared-admin-live.html?assessmentId=${id}`, { waitUntil: 'domcontentloaded' });
  await page.getByLabel('الجمهور').selectOption('targeted');
  await page.getByPlaceholder('ابحث باسم الطالب أو بريده').fill('prepared-owner');
  await page.getByRole('button', { name: 'بحث', exact: true }).click();
  await page.getByLabel(/prepared-owner@example.invalid/).check();
  await page.getByRole('button', { name: 'حفظ الإعدادات' }).click();
  await expect(page.getByText('حُفظت إعدادات الاختبار الجاهز.')).toBeVisible();
  await page.getByRole('button', { name: 'إتاحة الاختبار' }).click();
  await expect(page.getByText('الحالة: متاح')).toBeVisible();

  await login(process.env.PREPARED_OWNER_EMAIL!);
  const [firstList] = await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/v1/assessments/prepared-available') && response.status() === 200, { timeout: 120_000 }),
    page.goto('/quiz?mode=prepared', { waitUntil: 'domcontentloaded' }),
  ]);
  const fresh = (await firstList.json()).quizzes.find((quiz: { id: string }) => quiz.id === id);
  expect(fresh?.maxAttempts).toBe(2);
  expect(fresh?.attemptCount).toBe(0);
  expect(fresh?.canStart).toBe(true);
  await expect(page.getByText('المحاولات 0 من 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ابدأ الاختبار', exact: true }).click();
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();

  const [liveList] = await Promise.all([
    page.waitForResponse(response => response.url().includes('/api/v1/assessments/prepared-available') && response.status() === 200, { timeout: 120_000 }),
    page.goto('/quiz?mode=prepared', { waitUntil: 'domcontentloaded' }),
  ]);
  const live = (await liveList.json()).quizzes.find((quiz: { id: string }) => quiz.id === id);
  expect(live?.attemptCount).toBe(1);
  expect(typeof live?.inProgressAttemptId).toBe('string');
  expect(live.inProgressAttemptId.length).toBeGreaterThan(0);
  await expect(page.getByText('المحاولات 1 من 2', { exact: true })).toBeVisible();
  await expect(page.getByText('لديك محاولة قيد الحل')).toBeVisible();
  await page.getByRole('link', { name: 'استكمال المحاولة' }).click();
  await expect(page).toHaveURL(new RegExp(`/assessment-attempts/${live.inProgressAttemptId}`));
  await expect(page.getByText('سؤال تجريبي', { exact: true })).toBeVisible();
  console.log('genuine prepared quiz budget: real admin and learner login, remaining budget, live attempt resume');
});

async function resultAuditLogin(page:Page,email:string){
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const auth=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  const response=await auth;expect(response.status()).toBe(200);return (await response.json()).user.id as string;
}
async function resultAuditComplete(page:Page,answers:RegExp[]){
  for(let i=0;i<answers.length;i++){
    await page.getByRole('button',{name:answers[i]}).click();
    if(i+1<answers.length)await page.getByRole('button',{name:'التالي',exact:true}).click();
  }
  await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  await expect(page.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
}
test('result action audit assignment, placed training and strict remedial sample',async({page})=>{
  test.skip(process.env.PREPARED_RESULT_ACTION_AUDIT !== '1','isolated result action fixture only');
  test.setTimeout(180000);
  await resultAuditLogin(page,process.env.PREPARED_OWNER_EMAIL!);
  await page.goto('/dashboard?tab=school-tests');
  const start=page.waitForResponse(r=>r.url().includes('/assessment-assignments/')&&r.url().endsWith('/start')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'ابدأ التكليف'}).click();
  const started=await start;expect(started.status()).toBe(201);const original=(await started.json()).attempt.id;
  await resultAuditComplete(page,[/لا$/,/لا$/,/لا$/]);
  await page.goto('/dashboard?tab=quizzes');
  await page.locator(`a[href="/assessment-results/${original}"]`).first().click();
  await expect(page.getByRole('button',{name:'إعادة الاختبار غير متاحة من هنا'})).toBeDisabled();
  await page.getByRole('link',{name:'تدريبات الموضوع',exact:true}).click();
  const placement=page.waitForResponse(r=>r.url().includes('/assessment-placements/')&&r.url().endsWith('/start')&&r.request().method()==='POST');
  await page.getByTestId('foundation-topic-dialog').getByRole('button',{name:'بدء التدريب: تدريب الموضوع التجريبي'}).click();
  const placed=await placement;expect(placed.status()).toBe(201);const placedID=(await placed.json()).attempt.id;
  await resultAuditComplete(page,[/نعم$/]);
  await expect(page.getByRole('link',{name:'العودة لموضوع التأسيس'})).toBeVisible();
  await page.goto('/assessment-results/'+placedID);
  await expect(page.getByRole('button',{name:'إعادة الاختبار غير متاحة من هنا'})).toBeDisabled();
  await page.goto('/assessment-results/'+original);
  await page.getByRole('link',{name:'اختبار تدريبي إضافي',exact:true}).click();
  await expect(page.getByLabel('المسار')).toHaveValue('00000000-0000-4000-8000-000000000003');
  await expect(page.getByLabel('المادة')).toHaveValue('00000000-0000-4000-8000-000000000004');
  await expect(page.getByRole('checkbox',{name:'مهارة فرعية تجريبية'})).toBeChecked();
  const self=page.waitForResponse(r=>r.url().endsWith('/assessment-attempts/self')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'ابدأ الاختبار الذاتي الآن'}).click();
  const response=await self;expect(response.status(),await response.text()).toBe(409);expect((await response.json()).code).toBe('self_quiz_insufficient_questions');
  await expect(page.getByRole('alert')).toContainText('اختر عدداً أقل دون تغيير المهارة');
  const zero=await page.request.post('/api/v1/assessment-attempts/self',{headers:{'X-CSRF-Token':response.request().headers()['x-csrf-token']},data:{...response.request().postDataJSON(),skillIds:['00000000-0000-4000-8000-000000000206'],questionCount:1,startKey:'exact-zero-fixture'}});
  expect(zero.status(),await zero.text()).toBe(409);expect((await zero.json()).code).toBe('self_quiz_insufficient_questions');
  expect((await page.request.get('/api/v1/assessment-attempts/self/current')).status()).toBe(404);
  await page.getByLabel('عدد الأسئلة').fill('3');
  const reduced=page.waitForResponse(r=>r.url().endsWith('/assessment-attempts/self')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'ابدأ الاختبار الذاتي الآن'}).click();
  const ok=await reduced;expect(ok.status(),await ok.text()).toBe(200);const generated=(await ok.json()).attempt;
  expect(ok.request().postDataJSON().evidenceType).toBe('remediation');
  expect(generated.questions).toHaveLength(3);expect(generated.questions.map((q:{id:string})=>q.id)).not.toContain('00000000-0000-4000-8000-000000000205');
  await expect(page).toHaveURL(new RegExp('/assessment-attempts/'+generated.id));
});
test('result action audit direct and mock stale published revision',async({page,browser,baseURL})=>{
  test.skip(process.env.PREPARED_RESULT_ACTION_AUDIT !== '1','isolated result action fixture only');test.setTimeout(180000);
  await resultAuditLogin(page,process.env.PREPARED_OWNER_EMAIL!);
  const id=process.env.PREPARED_ASSESSMENT_ID!;
  const firstResponse=page.waitForResponse(r=>r.url().endsWith('/assessments/'+id+'/attempts')&&r.request().method()==='POST');
  await page.goto('/assessments/'+id+'/start');const first=(await(await firstResponse).json()).attempt.id;
  await resultAuditComplete(page,[/نعم$/,/نعم$/,/نعم$/]);
  const retry=page.waitForResponse(r=>r.url().endsWith('/assessments/'+id+'/attempts')&&r.request().method()==='POST');
  await page.getByRole('link',{name:'إعادة الاختبار',exact:true}).click();
  const secondResponse=await retry;expect(secondResponse.status()).toBe(201);expect(secondResponse.request().postDataJSON().expectedAssessmentVersion).toBe(1);
  const second=(await secondResponse.json()).attempt;expect(second.id).not.toBe(first);expect(second.attemptNumber).toBe(2);
  await resultAuditComplete(page,[/نعم$/,/نعم$/,/نعم$/]);
  await expect(page.getByRole('button',{name:'إعادة الاختبار غير متاحة من هنا'})).toBeDisabled();
  await page.goto('/assessment-results/'+first);await expect(page.getByRole('button',{name:'إعادة الاختبار غير متاحة من هنا'})).toBeDisabled();
  const mock=process.env.PREPARED_MOCK_ID!;
  await page.goto('/assessments/'+mock+'/start');await resultAuditComplete(page,[/نعم$/,/صحيح$/]);
  await page.getByRole('button',{name:/مراجعة الأسئلة/}).click();
  await expect(page.getByRole('heading',{name:'مراجعة الحلول والأسئلة'})).toBeVisible();
  await page.getByRole('button',{name:'العودة للملخص',exact:true}).click();
  const oldResult=page.url();await expect(page.getByRole('link',{name:'إعادة الاختبار',exact:true})).toBeVisible();
  const administrator=await browser.newContext({baseURL});
  try{
    expect((await administrator.request.post('/api/v1/auth/login',{data:{email:process.env.PREPARED_ADMIN_EMAIL,password:process.env.PREPARED_PASSWORD}})).status()).toBe(200);
    const headers={'X-CSRF-Token':(await (await administrator.request.get('/api/v1/auth/csrf')).json()).csrfToken},mockPath='/api/v1/assessments/'+mock;
    let definition=(await(await administrator.request.get(mockPath)).json()).assessment;
    const draft=await administrator.request.post(mockPath+'/workflow',{headers,data:{expectedRevision:definition.revision,status:'draft',reviewerNotes:''}});expect(draft.status(),await draft.text()).toBe(200);definition=(await draft.json()).assessment;
    const edit=await administrator.request.patch(mockPath,{headers,data:{expectedRevision:definition.revision,code:definition.code,ownerType:definition.ownerType,ownerUserId:definition.ownerUserId,ownerSchoolId:definition.ownerSchoolId,assignedTeacherId:definition.assignedTeacherId,isVisible:definition.isVisible,version:{...definition.version,title:definition.version.title+' - النسخة الثانية'},sections:definition.sections,questions:definition.questions}});
    expect(edit.status(),await edit.text()).toBe(200);definition=(await edit.json()).assessment;expect(definition.currentVersion).toBe(2);
    for(const status of ['pending_review','approved']){
      const wf=await administrator.request.post(mockPath+'/workflow',{headers,data:{expectedRevision:definition.revision,status,reviewerNotes:''}});expect(wf.status(),await wf.text()).toBe(200);definition=(await wf.json()).assessment;
    }
    const published=await administrator.request.post(mockPath+'/publication',{headers,data:{expectedRevision:definition.revision,published:true}});expect(published.status(),await published.text()).toBe(200);
  }finally{await administrator.close();}
  const stale=page.waitForResponse(r=>r.url().endsWith('/assessments/'+mock+'/attempts')&&r.request().method()==='POST');
  await page.getByRole('link',{name:'إعادة الاختبار',exact:true}).click();
  const refused=await stale;expect(refused.status(),await refused.text()).toBe(409);expect((await refused.json()).code).toBe('assessment_attempt_revision_changed');
  await expect(page.getByRole('alert')).toContainText('لم تبدأ محاولة جديدة');
  await page.getByRole('link',{name:'العودة إلى النتيجة وتحديث الخيارات'}).click();
  await expect(page).toHaveURL(oldResult);await expect(page.getByRole('button',{name:'إعادة الاختبار غير متاحة من هنا'})).toBeDisabled();
  console.log('AUDIT stale published revision prevented');
});
test('result action audit uncertain self starts A-B-A-reload and late actor switch',async({page})=>{
  test.skip(process.env.PREPARED_RESULT_ACTION_AUDIT !== '1','isolated result action fixture only');test.setTimeout(180000);
  const other=await resultAuditLogin(page,process.env.PREPARED_OTHER_EMAIL!);
  const url='/quiz?'+new URLSearchParams({mode:'self',evidenceType:'remediation',exactCount:'1',pathId:'00000000-0000-4000-8000-000000000003',subjectId:'00000000-0000-4000-8000-000000000004',skillIds:'00000000-0000-0000-0000-000000000021',questionCount:'1'});
  const keys:string[]=[],ids:string[]=[];
  let release:()=>void=()=>{};const held=new Promise<void>(r=>{release=r;});
  let settled:()=>void=()=>{};const finish=new Promise<void>(r=>{settled=r;});
  await page.route('**/api/v1/assessment-attempts/self',async route=>{
    const req=route.request().postDataJSON(),res=await route.fetch();expect(res.status(),await res.text()).toBe(200);
    keys.push(req.startKey);ids.push((await res.json()).attempt.id);
    if(keys.length<4)await route.abort('failed');
    else if(keys.length===5){await held;try{await route.fulfill({response:res});}catch{/* old document canceled request */}finally{settled();}}
    else await route.fulfill({response:res});
  });
  await page.goto(url);const start=page.getByRole('button',{name:'ابدأ الاختبار الذاتي الآن'}),error=page.getByRole('alert').filter({hasText:'تعذر بدء الاختبار'});
  await start.click();await expect(error).toBeVisible();
  await page.getByLabel('عدد الأسئلة').fill('2');await start.click();await expect(error).toBeVisible();
  await page.getByLabel('عدد الأسئلة').fill('1');await start.click();await expect(error).toBeVisible();
  await page.reload();await start.click();await expect(page).toHaveURL(/assessment-attempts\//);
  expect(keys[0]).not.toBe(keys[1]);expect(keys[2]).toBe(keys[0]);expect(keys[3]).toBe(keys[0]);expect(ids[0]).not.toBe(ids[1]);expect(ids[2]).toBe(ids[0]);expect(ids[3]).toBe(ids[0]);
  await page.goto(url);await page.getByLabel('عدد الأسئلة').fill('2');await start.click();
  await expect.poll(()=>keys.length).toBe(5);expect(keys[4]).toBe(keys[1]);expect(ids[4]).toBe(ids[1]);
  await page.context().clearCookies();const owner=await resultAuditLogin(page,process.env.PREPARED_OWNER_EMAIL!);expect(owner).not.toBe(other);
  release();await finish;await page.goto(url);await expect(start).toBeVisible();await expect(page).toHaveURL(/\/quiz\?/);
  expect(await page.evaluate(a=>sessionStorage.getItem('self-quiz-start:'+a)||'',other)).toContain(keys[1]);
  expect(await page.evaluate(a=>sessionStorage.getItem('self-quiz-start:'+a)||'',owner)).not.toContain(keys[1]);
  console.log('AUDIT self committed responses lost; scoped keys and stale actor navigation safe');
});

test('Result review actual persisted save state on real Go and PostgreSQL', async ({ page, browser, baseURL }) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_FOLLOWUP !== '1', 'requires isolated three-answer learner evidence fixture');
  test.setTimeout(120_000);
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const login=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  const assessmentId=process.env.PREPARED_ASSESSMENT_ID!;
  const complete = async () => {
    const start=page.waitForResponse(r=>r.url().endsWith('/assessments/'+assessmentId+'/attempts')&&r.request().method()==='POST');
    await page.goto('/assessments/'+assessmentId+'/start');
    const {attempt}=await (await start).json();
    await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
    for(const [i,choice] of ['نعم','لا'].entries()){
      const answer=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
      await page.getByRole('button',{name:new RegExp(choice+'$')}).click();
      expect((await answer).status()).toBe(200);
      if(i===0)await page.getByRole('button',{name:'التالي',exact:true}).click();
    }
    await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
    const submitted=page.waitForResponse(r=>r.url().endsWith('/'+attempt.id+'/submit')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
    const result=await submitted; expect(result.status()).toBe(200);
    expect((await result.json()).result).toMatchObject({correctAnswers:1,wrongAnswers:1,unanswered:1});
    return attempt.id as string;
  };
  const first=await complete();
  const second=await complete();
  const url=(id:string)=>'/assessment-results/'+id;
  const questionId='00000000-0000-0000-0000-000000000005';
  await page.goto(url(second));
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:915});
    await page.getByRole('button',{name:'تفاصيل أكثر'}).click();
    await expect(page.getByRole('dialog',{name:'تحليل المهارات'})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button',{name:/^مراجعة الأسئلة/}).click();
  const save=page.waitForResponse(r=>r.url().endsWith('/review/questions/'+questionId+'/saved')&&r.request().method()==='PUT');
  await page.getByRole('button',{name:'حفظ للمراجعة'}).click(); expect((await save).status()).toBe(200);
  await expect(page.getByRole('button',{name:'تم الحفظ'})).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button',{name:'تم الحفظ'})).toBeDisabled();
  await page.goto(url(first)+'?view=review');
  await expect(page.getByRole('button',{name:'تم الحفظ'})).toBeDisabled();
  const csrf=await page.request.get('/api/v1/auth/csrf');
  const removed=await page.request.delete('/api/v1/review/questions/'+questionId+'/saved',{headers:{'X-CSRF-Token':(await csrf.json()).csrfToken}});
  expect(removed.status()).toBe(200);
  await page.reload();await expect(page.getByRole('button',{name:'حفظ للمراجعة'})).toBeEnabled();
  const history=await page.request.get('/api/v1/assessment-attempts/results?page=1&limit=20');
  expect((await history.json()).items).toEqual(expect.arrayContaining([expect.objectContaining({attemptId:first,allowQuestionReview:true}),expect.objectContaining({attemptId:second,allowQuestionReview:true})]));
  const other=await browser.newContext({baseURL});
  try{
    const auth=await other.request.post('/api/v1/auth/login',{data:{email:process.env.PREPARED_OTHER_EMAIL,password:process.env.PREPARED_PASSWORD}});
    expect(auth.status()).toBe(200);
    const foreign=await other.request.get('/api/v1/assessment-attempts/'+second+'/review');
    expect([403,404]).toContain(foreign.status());
  }finally{await other.close();}
  console.log('genuine result review controls: mixed answers, details, persisted save and unsave, foreign attempt denied');
});

test('Result review policy actual navigation', async ({page}) => {
  const policy=process.env.PREPARED_RESULT_REVIEW_POLICY;
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || !['hidden','no-review','missing-card'].includes(policy || ''), 'requires an isolated result policy fixture');
  test.setTimeout(120_000);
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(process.env.PREPARED_OWNER_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const login=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  const assessmentId=process.env.PREPARED_ASSESSMENT_ID!;
  const start=page.waitForResponse(r=>r.url().endsWith('/assessments/'+assessmentId+'/attempts')&&r.request().method()==='POST');
  await page.goto('/assessments/'+assessmentId+'/start');
  const {attempt}=await (await start).json();
  await expect(page.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/نعم$/}).click();
  await page.getByRole('button',{name:'إنهاء الاختبار'}).click();
  const submitted=page.waitForResponse(r=>r.url().endsWith('/'+attempt.id+'/submit')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  expect((await submitted).status()).toBe(200);
  const result='/assessment-results/'+attempt.id;
  const response=await page.request.get('/api/v1/assessment-attempts/'+attempt.id+'/review');
  expect(response.status()).toBe(200);
  const {detail}=await response.json();
  if(policy==='hidden'){
    expect(detail).toMatchObject({showResultsReport:false,allowQuestionReview:true});
    await page.getByRole('link',{name:'عرض النتيجة والمراجعة'}).click();
    await expect(page.getByText(/تقرير الدرجات التفصيلي غير معروض/)).toBeVisible();
    await page.getByRole('button',{name:'إنهاء المراجعة',exact:true}).click();
    await expect(page).toHaveURL(/\/assessment-results$/);
    await page.goto(result+'?view=review&returnTo=%2Fdashboard');
    await page.setViewportSize({width:1440,height:915});
    await page.getByRole('button',{name:'إنهاء المراجعة والعودة',exact:true}).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    console.log('genuine hidden-report review exits to history and safe return path');
  }else if(policy==='no-review'){
    expect(detail.allowQuestionReview).toBe(false);
    expect(detail.questions || []).toHaveLength(0);
    const history=await page.request.get('/api/v1/assessment-attempts/results?page=1&limit=20');
    expect((await history.json()).items).toEqual([expect.objectContaining({attemptId:attempt.id,allowQuestionReview:false})]);
    await page.goto(result+'?view=history');
    await page.getByRole('button',{name:/اختبار تجريبي جاهز/}).click();
    await expect(page.getByRole('link',{name:'تحليل',exact:true})).toHaveCount(1);
    await expect(page.getByRole('link',{name:'مراجعة',exact:true})).toHaveCount(0);
    console.log('genuine no-review result exposes history analysis but no forbidden review link');
  }else {
    expect(detail.questions).toEqual([expect.objectContaining({canSaveForReview:false,savedForReview:false})]);
    await page.goto(result+'?view=review');
    await expect(page.getByRole('button',{name:'الحفظ غير متاح لهذا السؤال'})).toBeDisabled();
    const csrf=await page.request.get('/api/v1/auth/csrf');
    const rejected=await page.request.put('/api/v1/review/questions/'+detail.questions[0].questionId+'/saved',{headers:{'X-CSRF-Token':(await csrf.json()).csrfToken}});
    expect(rejected.status()).toBe(404);
    console.log('genuine historical result with no review card exposes unavailable save, no unauthorized creation');
  }
});

test('Admin question review queue scoped filtering and exact learner preview actual', async ({page,browser,baseURL})=>{
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_FOLLOWUP !== '1' || process.env.PREPARED_IMAGE_QUIZ !== '1', 'requires isolated revision and image fixtures');
  test.setTimeout(120_000);
  const path='00000000-0000-4000-8000-000000000003', sub='00000000-0000-4000-8000-000000000004';
  const revised='00000000-0000-4000-8000-000000000201';
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(process.env.PREPARED_ADMIN_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const login=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  const csrf=await page.request.get('/api/v1/auth/csrf');
  const newVersion=await page.request.post('/api/v1/questions/'+revised+'/versions',{headers:{'X-CSRF-Token':(await csrf.json()).csrfToken},data:{expectedCurrentVersion:1,version:{pathId:path,subjectId:sub,type:'mcq',text:'نسخة تجريبية بانتظار المراجعة',correctOptionIndex:1,options:[{text:'نعم'},{text:'لا'}],skillLinks:[{skillId:'00000000-0000-0000-0000-000000000020',relationType:'main'},{skillId:'00000000-0000-0000-0000-000000000021',relationType:'sub'}]}}});
  expect(newVersion.status(),await newVersion.text()).toBe(200);
  expect((await newVersion.json()).question).toMatchObject({currentVersion:2,workflowStatus:'pending_review'});
  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption(path);
  await page.getByLabel('مادة فلتر الأسئلة').selectOption(sub);
  const table=page.getByRole('region',{name:'جدول بنك الأسئلة'});
  const reviewTab=page.getByRole('tab',{name:/المراجعة/});
  await expect(table.getByRole('row').filter({hasText:'LIVE-SKILL-A'})).toBeVisible();
  await expect(reviewTab).toContainText('1');
  const query='?pathId='+path+'&subjectId='+sub+'&page=1&limit=50';
  const states=await page.request.get('/api/v1/questions'+query+'&workflowStatus=pending_review');
  expect((await states.json()).items).toEqual([expect.objectContaining({id:revised,currentVersion:2,workflowStatus:'pending_review'})]);
  await page.getByLabel('حالة فلتر الأسئلة').selectOption('approved');
  await expect(table.getByRole('row').filter({hasText:'LIVE-Q'})).toBeVisible();
  await expect(table.getByRole('row').filter({hasText:'LIVE-SKILL-A'})).toHaveCount(0);
  await expect(reviewTab).toContainText('1');
  const coverage=await page.request.get('/api/v1/questions/coverage'+query+'&workflowStatus=approved');
  expect(coverage.status()).toBe(200);
  expect(await coverage.json()).toMatchObject({approved:2,questionsTotal:2,pendingReview:0,pendingReviewInScope:1});
  const unrelated=await page.request.get('/api/v1/questions/coverage'+query+'&workflowStatus=approved&search=LIVE-SKILL-B');
  expect(await unrelated.json()).toMatchObject({pendingReviewInScope:0});
  console.log('genuine pending queue count independent of status, exact other scope filters preserved');
  await reviewTab.click();
  await expect(table.getByRole('row').filter({hasText:'LIVE-SKILL-A'})).toBeVisible();
  await expect(table.getByRole('row').filter({hasText:'LIVE-Q'})).toHaveCount(0);
  await expect(page.getByLabel('حالة فلتر الأسئلة')).toBeDisabled();
  const pendingRow=table.getByRole('row').filter({hasText:'LIVE-SKILL-A'});
  const exact=page.waitForResponse(r=>r.url().endsWith('/api/v1/questions/'+revised+'/staff')&&r.request().method()==='GET');
  await pendingRow.getByTitle('معاينة السؤال').click();
  expect((await exact).status()).toBe(200);
  const pendingPreview=page.getByRole('dialog',{name:'معاينة السؤال كما يراه الطالب'});
  await expect(pendingPreview.getByText('النسخة 2')).toBeVisible();
  await expect(pendingPreview.getByText('نسخة تجريبية بانتظار المراجعة',{exact:true})).toBeVisible();
  await expect(pendingPreview.getByText('نعم',{exact:true})).toBeVisible();
  await expect(pendingPreview.getByText('لا',{exact:true})).toBeVisible();
  await expect(pendingPreview.getByText('الإجابة الصحيحة ✓')).toHaveCount(0);
  await expect(pendingPreview.getByRole('button',{name:'اعتماد',exact:true})).toHaveCount(0);
  await pendingPreview.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
  const copied=page.waitForResponse(r=>r.url().endsWith('/api/v1/questions')&&r.request().method()==='POST');
  await pendingRow.getByTitle('نسخ السؤال').click();
  const duplicate=await copied; expect(duplicate.status()).toBe(201);
  const newQuestion=(await duplicate.json()).question;
  expect(newQuestion.workflowStatus).toBe('draft');
  await expect(page.getByText(/تم نسخ السؤال بنجاح/)).toBeVisible();
  await expect(pendingRow).toBeVisible();
  await expect(table.getByRole('row').filter({hasText:newQuestion.questionCode})).toHaveCount(0);
  await page.getByRole('button',{name:'إعادة ضبط الفلاتر'}).click();
  await expect(page.getByLabel('حالة فلتر الأسئلة')).toHaveValue('pending_review');
  await expect(pendingRow).toBeVisible();
  await expect(table.getByRole('row').filter({hasText:'LIVE-Q'})).toHaveCount(0);
  await expect(table.getByRole('row').filter({hasText:newQuestion.questionCode})).toHaveCount(0);
  await expect(page.getByText(/تم تطبيق فلتر «بانتظار المراجعة»/)).toBeVisible();
  console.log('genuine review-only queue survives reset and duplicate cannot pollute filtered results');
  await page.getByRole('tab',{name:'بنك الأسئلة'}).click();
  await expect(page.getByLabel('حالة فلتر الأسئلة')).toHaveValue('approved');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption(path);
  await page.getByLabel('مادة فلتر الأسئلة').selectOption(sub);
  await expect(table.getByRole('row').filter({hasText:'LIVE-Q'})).toBeVisible();
  const imageRow=table.getByRole('row').filter({hasText:'LIVE-Q'});
  await imageRow.getByTitle('معاينة السؤال').click();
  const preview=page.getByRole('dialog',{name:'معاينة السؤال كما يراه الطالب'});
  await expect(preview).toBeVisible();
  await expect(preview.getByText('معاينة كما يراها الطالب',{exact:true})).toBeVisible();
  await expect(preview.getByText('النسخة 1')).toBeVisible();
  await expect(preview.getByRole('img',{name:'صورة السؤال الكاملة',exact:true})).toBeVisible();
  await expect(preview.getByText('الإجابة الصحيحة ✓')).toHaveCount(0);
  await expect(preview.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'})).toHaveCount(0);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:915});
    await preview.getByRole('button',{name:width===390?'جوال':width===820?'تابلت':'كمبيوتر'}).click();
    await expect(preview.locator('[data-preview-width]')).toHaveAttribute('data-preview-width',width===390?'phone':width===820?'tablet':'wide');
    await expect(preview).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await preview.getByRole('img',{name:'صورة السؤال الكاملة',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await preview.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
  await imageRow.getByRole('button',{name:'فتح وتفاصيل'}).click();
  const editor=page.getByRole('dialog',{name:'مراجعة وتعديل عرض السؤال'});
  await expect(editor.getByText('معاينة كما يراها الطالب',{exact:true})).toBeVisible();
  await expect(editor.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'})).toBeVisible();
  console.log('genuine exact staff learner preview for image, no key or editing, separate detail and zoom retained');
  const other=await browser.newContext({baseURL});
  try{
    const auth=await other.request.post('/api/v1/auth/login',{data:{email:process.env.PREPARED_OWNER_EMAIL,password:process.env.PREPARED_PASSWORD}});
    expect(auth.status()).toBe(200);
    const denied=await other.request.get('/api/v1/questions/'+revised+'/staff');
    expect([403,404]).toContain(denied.status());
    const published=await other.request.get('/api/v1/questions/'+revised);
    expect(published.status()).toBe(200);
    const {question}=await published.json();
    expect(question.version).toBe(1);
    expect(question).not.toHaveProperty('correctOptionIndex');
    expect(question).not.toHaveProperty('sourceMeta');
    console.log('genuine learner retains published v1 while staff pending v2 remains private');
  }finally{await other.close();}
});

test('Continuous staff question review uses paged exact options without per-row detail requests', async ({page,browser,baseURL})=>{
  test.skip(process.env.PREPARED_QUIZ_LIVE!=='1'||process.env.PREPARED_STAFF_AUTHORING!=='1'||process.env.PREPARED_FULL_MOCK_PROFILE!=='1','isolated large review fixture');
  test.setTimeout(120000);
  const path='00000000-0000-4000-8000-000000000003', subject='00000000-0000-4000-8000-000000000004';
  const login=async(p:Page,email:string)=>{
    await p.goto('/login');await p.locator('#smart-login-input').fill(email);await p.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const res=p.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await p.locator('#smart-login-submit').click();expect((await res).status()).toBe(200);await expect(p).not.toHaveURL(/\/login(?:\?|$)/);
  };
  await login(page,process.env.PREPARED_ADMIN_EMAIL!);
  const list='/api/v1/questions?pathId='+path+'&subjectId='+subject+'&search=LIVE-PROFILE-&limit=50';
  const first=await page.request.get(list+'&includeOptions=true');
  expect(first.status()).toBe(200);
  expect(first.headers()['cache-control']).toBe('private, no-store');
  const data=await first.json();
  expect(data.items).toHaveLength(50);expect(data.hasMore).toBe(true);
  expect(data.items[0].options).toEqual([{index:0,text:'خيار تجريبي 0',assetId:''},{index:1,text:'خيار تجريبي 1',assetId:''},{index:2,text:'خيار تجريبي 2',assetId:''},{index:3,text:'خيار تجريبي 3',assetId:''}]);
  expect(data.items[0]).not.toHaveProperty('correctOptionIndex');
  const ordinary=await page.request.get(list);expect((await ordinary.json()).items[0]).not.toHaveProperty('options');
  const second=await page.request.get(list+'&page=2&includeOptions=true');const next=await second.json();expect(next.items).toHaveLength(50);
  const third=await page.request.get(list+'&page=3&includeOptions=true');const final=await third.json();expect(final.items).toHaveLength(19);expect(final.hasMore).toBe(false);
  expect(new Set([...data.items,...next.items,...final.items].map((q:{id:string})=>q.id)).size).toBe(119);
  const detailRequests:string[]=[];page.on('request',r=>{if(/\/api\/v1\/questions\/[^/]+\/staff(?:\?|$)/.test(r.url())&&r.method()==='GET')detailRequests.push(r.url());});
  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption(path);
  await page.getByLabel('مادة فلتر الأسئلة').selectOption(subject);
  await page.getByLabel('بحث بنك الأسئلة').fill('LIVE-PROFILE-');
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const region=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  await expect(region.locator('article').first()).toBeVisible();
  const card=region.locator('article').filter({hasText:data.items[0].questionCode});
  await expect(card.getByText('خيار تجريبي ٣',{exact:true})).toBeVisible();
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    await expect(card).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await card.getByRole('checkbox').check();
  await expect(page.getByRole('button',{name:'اعتماد جماعي (1)'})).toBeVisible();
  // Archive-only by design: bulk removal is archiving, never permanent deletion.
  await expect(page.getByRole('button',{name:'أرشفة جماعية (1)'})).toBeVisible();
  await expect(page.getByRole('button',{name:/حذف نهائي/})).toHaveCount(0);
  expect(detailRequests).toEqual([]);
  const student=await browser.newContext({baseURL});const learner=await student.newPage();
  try{await login(learner,process.env.PREPARED_OWNER_EMAIL!);expect((await learner.request.get(list+'&includeOptions=true')).status()).toBe(403);}finally{await student.close();}
  const trainer=await browser.newContext({baseURL});const teacher=await trainer.newPage();
  try{await login(teacher,'prepared-trainer@example.invalid');const permitted=await teacher.request.get(list+'&includeOptions=true');expect(permitted.status()).toBe(200);expect((await permitted.json()).items).toHaveLength(0);}finally{await trainer.close();}
});

test('Continuous trainer review and admin partial workflow retain exact failed selections', async ({page,browser,baseURL})=>{
  test.skip(process.env.PREPARED_QUIZ_LIVE!=='1'||process.env.PREPARED_STAFF_CONTINUOUS!=='1'||process.env.PREPARED_STAFF_AUTHORING!=='1','isolated reviewer fixture');
  test.setTimeout(120000);
  const path='00000000-0000-4000-8000-000000000003', subject='00000000-0000-4000-8000-000000000004';
  const login=async(p:Page,email:string)=>{
    await p.goto('/login');
    await p.locator('#smart-login-input').fill(email);
    await p.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const res=p.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await p.locator('#smart-login-submit').click();
    expect((await res).status()).toBe(200);
    await expect(p).not.toHaveURL(/\/login(?:\?|$)/);
  };
  const noDetails:string[]=[];
  page.on('request',r=>{if(/\/api\/v1\/questions\/[^/]+\/staff(?:\?|$)/.test(r.url())&&r.method()==='GET')noDetails.push(r.url());});
  await login(page,'prepared-reviewer@example.invalid');
  await page.goto('/trainer-dashboard');
  await page.getByRole('button',{name:'بنك الأسئلة والتمارين',exact:true}).click();
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  await expect(review.getByLabel('مسار مراجعة المدرب')).toHaveValue(path);
  await review.getByLabel('مادة مراجعة المدرب').selectOption(subject);
  await expect(review.getByLabel('مادة مراجعة المدرب')).toHaveValue(subject);
  await expect(review.locator('article')).toHaveCount(50);
  const card=(code:string)=>review.locator('article').filter({has:page.getByLabel(`تحديد السؤال ${code}`,{exact:true})});
  await expect(card('LIVE-TRAINER-REVIEW-2').getByText('اختيار المراجعة ٣',{exact:true})).toBeVisible();
  for(const [width,height] of [[390,844],[820,1180],[1440,900]]){
    await page.setViewportSize({width,height});
    await expect(card('LIVE-TRAINER-REVIEW-2')).toBeVisible();
    await card('LIVE-TRAINER-REVIEW-2').scrollIntoViewIfNeeded();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:`test-results/trainer-continuous-review-${width}.png`});
  }
  await review.getByRole('button',{name:'الصفحة التالية'}).click();
  await expect(review.locator('article')).toHaveCount(2);
  await expect(review.getByRole('button',{name:'الصفحة التالية'})).toBeDisabled();
  await review.getByRole('button',{name:'الصفحة السابقة'}).click();
  await expect(review.locator('article')).toHaveCount(50);
  await card('LIVE-TRAINER-REVIEW-1').getByRole('checkbox').check();
  await card('LIVE-TRAINER-REVIEW-2').getByRole('checkbox').check();
  await expect(review.getByRole('button',{name:'اعتماد جماعي (2)'})).toBeDisabled();
  await expect(review.getByRole('button',{name:'أرشفة جماعية (2)'})).toBeVisible();
  await expect(review.getByRole('button',{name:/حذف نهائي/})).toHaveCount(0);
  await card('LIVE-TRAINER-REVIEW-1').getByRole('checkbox').uncheck();
  const read=await page.request.get(`/api/v1/questions?pathId=${path}&subjectId=${subject}&search=LIVE-TRAINER-REVIEW-2&includeOptions=true`);
  expect(read.status()).toBe(200);
  const data=await read.json();
  const target=data.items.find((q:{questionCode:string})=>q.questionCode==='LIVE-TRAINER-REVIEW-2');
  expect(target.options).toHaveLength(4);
  expect(target).not.toHaveProperty('correctOptionIndex');
  expect((await page.request.get('/api/v1/questions?includeOptions=true')).status()).toBe(403);
  // Browsing, paging and selection never fetch per-row editorial details.
  expect(noDetails).toEqual([]);
  const workflow=page.waitForResponse(r=>r.url().endsWith(`/questions/${target.id}/workflow`)&&r.request().method()==='PATCH');
  await review.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  expect((await workflow).status()).toBe(200);
  await expect(page.getByText('تم اعتماد 1 سؤال، وتعذر تنفيذ الإجراء على 0.',{exact:true})).toBeVisible();
  await expect(card('LIVE-TRAINER-REVIEW-2').getByText('معتمد · النسخة 1',{exact:true})).toBeVisible();
  // Explicit approval validates only the chosen, exact staff revision first.
  expect(noDetails.map(url=>new URL(url).pathname)).toEqual([`/api/v1/questions/${target.id}/staff`]);
  await page.getByRole('button',{name:'عرض القائمة'}).click();
  const normalCard=page.locator('div.rounded-3xl').filter({has:page.getByText('LIVE-TRAINER-REVIEW-2',{exact:true})});
  await expect(normalCard.getByText('معتمد',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  await expect(card('LIVE-TRAINER-REVIEW-2').getByText('معتمد · النسخة 1',{exact:true})).toBeVisible();
  const learner=await browser.newContext({baseURL});
  try {
    const p=await learner.newPage();
    await login(p,process.env.PREPARED_OWNER_EMAIL!);
    const published=await p.request.get(`/api/v1/questions/${target.id}`);
    expect(published.status()).toBe(200);
    expect((await published.json()).question).not.toHaveProperty('correctOptionIndex');
  } finally {await learner.close();}
  const ungranted=await browser.newContext({baseURL});
  try {
    const p=await ungranted.newPage();
    await login(p,'prepared-trainer@example.invalid');
    const denied=await p.request.get(`/api/v1/questions?pathId=${path}&subjectId=${subject}&search=LIVE-TRAINER-REVIEW-&includeOptions=true`);
    expect(denied.status()).toBe(200);expect((await denied.json()).items).toHaveLength(0);
    expect((await p.request.get(`/api/v1/questions/${target.id}/staff`)).status()).toBe(403);
    const assignedNoGrant=await p.request.get(`/api/v1/questions?pathId=${path}&subjectId=${subject}&search=LIVE-NO-REVIEW-GRANT&includeOptions=true`);
    expect(assignedNoGrant.status()).toBe(200);
    const noGrant=(await assignedNoGrant.json()).items[0];
    expect(noGrant.questionCode).toBe('LIVE-NO-REVIEW-GRANT');
    expect(noGrant).not.toHaveProperty('options');
    expect((await p.request.get(`/api/v1/questions/${noGrant.id}/staff`)).status()).toBe(403);
    const own=await p.request.get(`/api/v1/questions?pathId=${path}&subjectId=${subject}&search=LIVE-OWN-TRAINER-REVIEW&includeOptions=true`);
    expect(own.status()).toBe(200);
    const authored=(await own.json()).items[0];
    expect(authored.options).toHaveLength(4);
    const deniedCsrf=(await(await p.request.get('/api/v1/auth/csrf')).json()).csrfToken;
    const deleted=await p.request.post('/api/v1/questions/bulk-delete',{headers:{'X-CSRF-Token':deniedCsrf},data:{ids:[authored.id]}});
    expect(deleted.status()).toBe(200);expect((await deleted.json()).blocked[0].reason).toBe('غير مصرح بحذف هذا السؤال');
  } finally {await ungranted.close();}
  const admin=await browser.newContext({baseURL});
  try {
    const p=await admin.newPage();await login(p,process.env.PREPARED_ADMIN_EMAIL!);
    await p.goto('/admin-dashboard/questions');
    await p.getByLabel('مسار فلتر الأسئلة').selectOption(path);
    await p.getByLabel('مادة فلتر الأسئلة').selectOption(subject);
    await p.getByLabel('بحث بنك الأسئلة').fill('LIVE-STAFF-BULK-');
    await p.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
    const region=p.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
    await expect(region.locator('article')).toHaveCount(2);
    await region.getByText('تحديد جميع الأسئلة المعروضة').click();
    await p.getByRole('button',{name:'اعتماد جماعي (2)'}).click();
    await expect(p.getByText('تم اعتماد 1 سؤال، وتعذر تنفيذ الإجراء على 1.',{exact:true})).toBeVisible();
    await expect(region.getByLabel('تحديد السؤال LIVE-STAFF-BULK-PENDING',{exact:true})).not.toBeChecked();
    await expect(region.getByLabel('تحديد السؤال LIVE-STAFF-BULK-ARCHIVED',{exact:true})).toBeChecked();
    const persisted=await p.request.get(`/api/v1/questions?pathId=${path}&subjectId=${subject}&search=LIVE-STAFF-BULK-`);
    expect(persisted.status()).toBe(200);
    expect((await persisted.json()).items.map((q:{questionCode:string;workflowStatus:string})=>[q.questionCode,q.workflowStatus])).toEqual(expect.arrayContaining([['LIVE-STAFF-BULK-PENDING','approved'],['LIVE-STAFF-BULK-ARCHIVED','archived']]));
    // The retained failed selection is already archived: bulk archive must
    // skip it truthfully instead of claiming a second archival.
    await p.getByRole('button',{name:'أرشفة جماعية (1)'}).click();
    await p.getByTestId('confirm-dialog-confirm').click();
    await expect(p.getByText('تمت أرشفة 0 سؤال، وتعذر تنفيذ الإجراء على 0. تم تخطي 1 سؤال لظهوره بالحالة المطلوبة قبل التنفيذ؛ جارٍ تحديث القائمة للتحقق.',{exact:true})).toBeVisible();
    await p.getByLabel('بحث بنك الأسئلة').fill('LIVE-Q');
    await expect(region.locator('article')).toHaveCount(2);
    const independent=region.getByLabel('تحديد السؤال LIVE-Q-DISPOSABLE',{exact:true});
    const linked=region.getByLabel('تحديد السؤال LIVE-Q',{exact:true});
    await independent.check(); await linked.check();
    await expect(p.getByRole('button',{name:/حذف نهائي/})).toHaveCount(0);
    const archiveResponses:Promise<number>[]=[];
    const collectArchive=(r:{url():string;request():{method():string};status():number})=>{
      if(/\/api\/v1\/questions\/[^/]+\/workflow$/.test(new URL(r.url()).pathname)&&r.request().method()==='PATCH')archiveResponses.push(Promise.resolve(r.status()));
    };
    p.on('response',collectArchive);
    await p.getByRole('button',{name:'أرشفة جماعية (2)'}).click();
    await p.getByTestId('confirm-dialog-confirm').click();
    await expect(p.getByText('تمت أرشفة 2 سؤال، وتعذر تنفيذ الإجراء على 0.',{exact:true})).toBeVisible();
    p.off('response',collectArchive);
    expect(await Promise.all(archiveResponses)).toEqual([200,200]);
    // Archiving preserves both questions, their versions and the
    // assessment-pinned reference; only the workflow status changes.
    await expect(region.getByText('مؤرشف · النسخة 2',{exact:true})).toBeVisible();
    await expect(region.getByText('مؤرشف · النسخة 1',{exact:true})).toBeVisible();
    await expect(independent).not.toBeChecked();
    await expect(linked).not.toBeChecked();
    const archived=await p.request.get(`/api/v1/questions?pathId=${path}&subjectId=${subject}&search=LIVE-Q`);
    expect(archived.status()).toBe(200);
    expect((await archived.json()).items.map((q:{questionCode:string;workflowStatus:string})=>[q.questionCode,q.workflowStatus])).toEqual(expect.arrayContaining([['LIVE-Q-DISPOSABLE','archived'],['LIVE-Q','archived']]));
    expect((await p.request.get('/api/v1/questions/00000000-0000-4000-8000-000000005001/staff')).status()).toBe(200);
    expect((await p.request.get('/api/v1/questions/00000000-0000-0000-0000-000000000005/staff')).status()).toBe(200);
  } finally {await admin.close();}
  console.log('ACTUAL_CONTINUOUS_REVIEW: scoped trainer 50/2, full exact choices three widths, self-approval disabled, archive-only bulk actions with no delete button, assigned approval persisted and learner-safe, unassigned denied, assigned no-grant options omitted, author exact options, bulk-delete API permission denied, admin partial approval retains archived failed selection, already-archived selection truthfully skipped, mixed bulk archive archives independent two-version and assessment-linked questions while preserving both, trainer list refresh');
});

test('subject path visibility and learner access policies are persisted and reversible', async ({page,browser,baseURL})=>{
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_FOLLOWUP !== '1' || !baseURL?.startsWith('http://127.0.0.1:'), 'isolated loopback-only audit');
  test.setTimeout(120000);
  const path='00000000-0000-4000-8000-000000000003', subject='00000000-0000-4000-8000-000000000004';
  const topic='00000000-0000-0000-0000-000000000022', lesson='00000000-0000-0000-0000-000000000024';
  const login=async(p:Page,email:string)=>{
    await p.goto('/login');
    await p.locator('#smart-login-input').fill(email);
    await p.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const response=p.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await p.locator('#smart-login-submit').click();expect((await response).status()).toBe(200);
    await expect(p).not.toHaveURL(/\/login(?:\?|$)/);
  };
  await login(page,process.env.PREPARED_ADMIN_EMAIL!);
  const patch=async(kind:string,id:string,data:unknown)=>{
    const csrf=await page.request.get('/api/v1/auth/csrf');
    const res=await page.request.patch('/api/v1/taxonomy/admin/'+kind+'/'+id,{headers:{'X-CSRF-Token':(await csrf.json()).csrfToken},data});
    expect(res.status(),await res.text()).toBe(200);
  };
  await patch('paths',path,{showSubjectCards:false,showMockExamCard:false,showPackageCard:false});
  const settings={showCourses:false,showSkills:false,showBanks:false,showTests:false,showLibrary:false,lockSkillsForNonSubscribers:true,lockBanksForNonSubscribers:true,lockTestsForNonSubscribers:true,lockLibraryForNonSubscribers:true};
  await patch('subjects',subject,{name:'مادة تجريبية',settings});
  const publicData=await page.request.get('/api/v1/taxonomy/bootstrap?phase=core');expect(publicData.status()).toBe(200);
  const taxonomy=await publicData.json();
  expect(taxonomy.paths.find((x:{id:string})=>x.id===path)).toMatchObject({showSubjectCards:false,showMockExamCard:false,showPackageCard:false});
  expect(taxonomy.subjects.find((x:{id:string})=>x.id===subject)).toMatchObject({settings});
  const student=await browser.newContext({baseURL});const p=await student.newPage();
  let catalogReads=0,topicReads=0;
  p.on('request',request=>{const endpoint=new URL(request.url()).pathname;if(endpoint==='/api/v1/learning-spaces/'+path+'/subjects/'+subject)catalogReads++;if(endpoint==='/api/v1/learning-spaces/foundation/'+topic)topicReads++;});
  try{
    await login(p,process.env.PREPARED_OWNER_EMAIL!);
    for(const width of [390,820,1440]){
      await p.setViewportSize({width,height:900});
      await p.goto('/category/'+path);
      await expect(p.getByText('لا توجد بطاقات معروضة لهذا المسار حاليًا.',{exact:true})).toBeVisible();
      await expect(p.getByRole('heading',{name:'مادة تجريبية',exact:true})).toHaveCount(0);
      await expect(p.getByRole('heading',{name:'اختبارات محاكية',exact:true})).toHaveCount(0);
      await expect(p.getByRole('heading',{name:'عروض وباقات',exact:true})).toHaveCount(0);
      await expect.poll(()=>p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await p.goto('/category/'+path+'?subject='+subject+'&tab=skills&topic='+topic+'&content=lessons');
    await expect(p.getByText('موضوع رئيسي تجريبي',{exact:true})).toHaveCount(0);
    await expect(p.getByText('لا توجد أقسام معروضة لهذه المادة حاليًا.',{exact:true})).toBeVisible();
    const space=p.getByTestId('legacy-learning-space');
    for(const name of ['الدورات','التأسيس','التدريب','الاختبارات','المكتبة'])await expect(space.getByRole('button',{name,exact:true})).toHaveCount(0);

    expect(catalogReads).toBe(0);expect(topicReads).toBe(0);
    const topicResponse=await p.request.get('/api/v1/learning-spaces/foundation/'+topic);
    expect(topicResponse.status()).toBe(200);
    const detail=(await topicResponse.json()).topic;
    expect(detail.isLocked).toBe(true);
    expect(detail.isFree).toBe(false);
    const mediaResponse=await p.request.get('/api/v1/learning-spaces/foundation/'+topic+'/lessons/'+lesson);
    expect(mediaResponse.status()).toBe(403);
    await patch('subjects',subject,{settings:{...settings,showSkills:true,lockSkillsForNonSubscribers:false}});
    await p.goto('/category/'+path+'?subject='+subject+'&tab=skills');
    await expect(p.getByText('موضوع رئيسي تجريبي',{exact:true})).toBeVisible();
    expect(catalogReads).toBeGreaterThan(0);
    console.log('ACTUAL_HIDDEN_LEARNING_CATALOG_ZERO_AND_RESTORED');
    expect((await p.request.get('/api/v1/learning-spaces/foundation/'+topic+'/lessons/'+lesson)).status()).toBe(200);
    await patch('paths',path,{showSubjectCards:true,showMockExamCard:true,showPackageCard:true});
    await p.goto('/category/'+path);
    await expect(p.getByRole('heading',{name:'مادة تجريبية',exact:true})).toBeVisible();
    await expect(p.getByRole('heading',{name:'اختبارات محاكية',exact:true})).toBeVisible();
    await expect(p.getByRole('heading',{name:'عروض وباقات',exact:true})).toBeVisible();
    const csrf=await p.request.get('/api/v1/auth/csrf');
    const deny=await p.request.patch('/api/v1/taxonomy/admin/subjects/'+subject,{headers:{'X-CSRF-Token':(await csrf.json()).csrfToken},data:{isVisible:false}});
    expect(deny.status()).toBe(403);
    await patch('paths',path,{isVisible:false});
    const after=await p.request.get('/api/v1/taxonomy/bootstrap?phase=core');
    expect((await after.json()).paths.some((x:{id:string})=>x.id===path)).toBe(false);
    const blocked=await p.request.get('/api/v1/learning-spaces/'+path+'/subjects/'+subject+'?limit=50');
    expect([403,404]).toContain(blocked.status());
    await patch('paths',path,{isVisible:true});
    const restored=await p.request.get('/api/v1/learning-spaces/'+path+'/subjects/'+subject+'?limit=50');
    expect(restored.status()).toBe(200);
    console.log('ACTUAL_PATH_VISIBILITY_AND_ACCESS_RESTORED');
  }finally{await student.close();}
});

test('subject mock actual independent visibility and lifecycle', async ({page,browser,baseURL})=>{
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_SKILL_FOLLOWUP !== '1' || process.env.PREPARED_SUBJECT_MOCKS !== '1' || !baseURL?.startsWith('http://127.0.0.1:'), 'isolated loopback-only audit');
  test.setTimeout(180000);
  const path='00000000-0000-4000-8000-000000000003',subject='00000000-0000-4000-8000-000000000004',sibling='00000000-0000-0000-0000-000000000007';
  const question='00000000-0000-0000-0000-000000000005',title='محاكي مادة تجريبي مستقل';
  const login=async(p:Page,email:string)=>{
    await p.goto('/login');
    await p.locator('#smart-login-input').fill(email);
    await p.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
    const response=p.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await p.locator('#smart-login-submit').click();expect((await response).status()).toBe(200);
    await expect(p).not.toHaveURL(/\/login(?:\?|$)/);
  };
  await login(page,process.env.PREPARED_ADMIN_EMAIL!);
  const adminHeaders=async()=>({'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken});
  const patch=async(kind:string,id:string,data:unknown)=>{
    const response=await page.request.patch('/api/v1/taxonomy/admin/'+kind+'/'+id,{headers:await adminHeaders(),data});
    expect(response.status(),await response.text()).toBe(200);
  };
  await patch('paths',path,{showSubjectCards:true,showMockExamCard:false});
  await patch('subjects',subject,{settings:{showCourses:false,showSkills:false,showBanks:false,showTests:false,showLibrary:false,showSubjectMocks:false,lockTestsForNonSubscribers:true}});
  const section=crypto.randomUUID();
  const headers=await adminHeaders();
  const created=await page.request.post('/api/v1/assessments',{headers,data:{
    code:'LIVE-SUBJECT-MOCK-INDEPENDENT',ownerType:'platform',isVisible:true,
    version:{title,pathId:path,subjectId:subject,accessType:'free',kind:'mock',optionLayout:'auto',passingScore:50,maxAttempts:1,showResultsReport:true,showAnswers:true,showExplanations:true,allowQuestionReview:true,presentation:{},mockCategory:'specialized',mockPresentationMode:'flexible',mockStrictSectionLock:false,mockTargetScore:60},
    sections:[{id:section,title:'قسم المادة',subjectId:subject,domain:'general',sortOrder:1}],
    questions:[{questionId:question,questionVersion:1,sectionId:section,sortOrder:1,points:1}],
  }});
  expect(created.status(),await created.text()).toBe(201);
  let def=(await created.json()).assessment;
  for(const status of ['pending_review','approved']){
    const res=await page.request.post('/api/v1/assessments/'+def.id+'/workflow',{headers,data:{expectedRevision:def.revision,status,reviewerNotes:''}});
    expect(res.status(),await res.text()).toBe(200);def=(await res.json()).assessment;
  }
  const pub=await page.request.post('/api/v1/assessments/'+def.id+'/publication',{headers,data:{expectedRevision:def.revision,published:true}});
  expect(pub.status(),await pub.text()).toBe(200);def=(await pub.json()).assessment;
  const placed=await page.request.post('/api/v1/assessments/'+def.id+'/placements',{headers,data:{expectedPublishedVersion:def.publishedVersion,pathId:path,subjectId:subject,slot:'tests',accessType:'inherit',isVisible:true}});
  expect(placed.status(),await placed.text()).toBe(201);
  const placementId=(await placed.json()).placement.id;
  const adminURL='/admin-dashboard/taxonomy?tab=subjects&subject='+subject+'&subjectTab=settings';
  await page.goto(adminURL);
  const toggle=page.getByLabel('تبويب "محاكيات المادة"',{exact:true});
  const save=async(expected:Record<string,boolean>)=>{
    const persisted=page.waitForResponse(r=>r.url().endsWith('/taxonomy/admin/subjects/'+subject)&&r.request().method()==='PATCH');
    await page.getByRole('button',{name:'حفظ التعديلات',exact:true}).click();
    const response=await persisted;expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({settings:expected});
    await expect(page.getByText('تم حفظ إعدادات المادة بنجاح')).toBeVisible();
    await expect(page.getByRole('button',{name:'حفظ التعديلات',exact:true})).toBeDisabled();
  };
  await expect(toggle).not.toBeChecked();
  await toggle.check();await save({showSubjectMocks:true});
  console.log('ACTUAL_T6_SUBJECT_SETTINGS_DELTA');
  const student=await browser.newContext({baseURL});const p=await student.newPage();
  try{
    await login(p,process.env.PREPARED_OWNER_EMAIL!);
    const subjectURL='/category/'+path+'?subject='+subject+'&tab=mocks';
    // Item-level controls use the exact current placement and preserve the other setting.
    await page.goto('/admin-dashboard/taxonomy?tab=subjects&subject='+subject+'&subjectTab=exams');
    const staffCard=page.getByRole('article').filter({hasText:title});
    const availability='/api/v1/assessment-placements/available?pathId='+path+'&subjectId='+subject+'&slot=tests&assessmentKind=mock';
    const row=async(current:Page)=>{
      const response=await current.request.get(availability);expect(response.status(),await response.text()).toBe(200);
      return ((await response.json()).items||[]).find((x:{placementId:string})=>x.placementId===placementId);
    };
    // Staff cannot mislabel an inherited paid policy as free.
    await expect(staffCard.getByText('ضمن باقة',{exact:true})).toBeVisible();
    expect(await row(p)).toMatchObject({accessAllowed:false,accessType:'package'});
    await staffCard.getByRole('button',{name:'جعله مجانيًا ('+title+')',exact:true}).click();
    await expect(staffCard.getByText('مجاني',{exact:true})).toBeVisible();
    expect(await row(p)).toMatchObject({accessAllowed:true,accessType:'free'});
    await staffCard.getByRole('button',{name:'إخفاء ('+title+')',exact:true}).click();
    await expect(staffCard.getByText('مخفي',{exact:true})).toBeVisible();
    expect(await row(p)).toBeUndefined();
    await staffCard.getByRole('button',{name:'إظهار ('+title+')',exact:true}).click();
    await expect(staffCard.getByText('ظاهر',{exact:true})).toBeVisible();
    expect(await row(p)).toMatchObject({accessAllowed:true,accessType:'free'});
    await staffCard.getByRole('button',{name:'جعله ضمن باقة ('+title+')',exact:true}).click();
    await expect(staffCard.getByText('ضمن باقة',{exact:true})).toBeVisible();
    expect(await row(p)).toMatchObject({accessAllowed:false,accessType:'package'});
    const subscriber=await browser.newContext({baseURL});const subscriberPage=await subscriber.newPage();
    try{
      await login(subscriberPage,process.env.PREPARED_OTHER_EMAIL!);
      expect(await row(subscriberPage)).toMatchObject({accessAllowed:true,accessType:'package'});
    }finally{await subscriber.close();}
    await page.reload();
    await expect(staffCard.getByText('ضمن باقة',{exact:true})).toBeVisible();
    await staffCard.getByRole('button',{name:'جعله مجانيًا ('+title+')',exact:true}).click();
    await expect(staffCard.getByText('مجاني',{exact:true})).toBeVisible();
    expect(await row(p)).toMatchObject({accessAllowed:true,accessType:'free'});

    await p.goto('/category/'+path);
    await expect(p.getByRole('heading',{name:'اختبارات محاكية',exact:true})).toHaveCount(0);
    const catalog=await p.request.get('/api/v1/public/mock-exams');expect(catalog.status()).toBe(200);
    expect((await catalog.json()).mocks.some((x:{id:string})=>x.id===def.id)).toBe(false);
    const other=await p.request.get('/api/v1/assessment-placements/available?pathId='+path+'&subjectId='+sibling+'&slot=tests&assessmentKind=mock');
    expect(other.status()).toBe(200);expect(((await other.json()).items||[]).some((x:{placementId:string})=>x.placementId===placementId)).toBe(false);
    await p.goto(subjectURL);
    const space=p.getByTestId('legacy-learning-space');
    await expect(space.getByRole('button',{name:'المحاكيات',exact:true})).toBeVisible();
    for(const name of ['الدورات','التأسيس','التدريب','الاختبارات','المكتبة'])await expect(space.getByRole('button',{name,exact:true})).toHaveCount(0);
    const card=space.getByRole('article').filter({has:p.getByRole('heading',{name:title,exact:true})});
    await expect(card).toBeVisible();
    for(const width of [390,820,1440]){
      await p.setViewportSize({width,height:900});
      await expect.poll(()=>p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    const start=p.waitForResponse(r=>r.url().endsWith('/assessment-placements/'+placementId+'/start')&&r.request().method()==='POST');
    await card.getByRole('button',{name:'ابدأ الاختبار',exact:true}).click();
    const started=await start;expect([200,201]).toContain(started.status());
    expect((await started.json()).attempt.assessmentId).toBe(def.id);
    await p.getByRole('button',{name:'أ نعم',exact:true}).click();
    await p.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
    await p.getByRole('button',{name:'نعم، قم بالتسليم',exact:true}).click();
    await expect(p.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
    const resultURL=p.url();
    await page.goto(adminURL);
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await page.getByLabel('تبويب "الاختبارات والتقييم"',{exact:true}).check();
    await save({showSubjectMocks:false,showTests:true});
    await p.goto(subjectURL);
    await expect(space.getByRole('button',{name:'المحاكيات',exact:true})).toHaveCount(0);
    await expect(space.getByRole('button',{name:'الاختبارات',exact:true})).toBeVisible();
    await expect(card).toHaveCount(0);
    await p.goto(resultURL);
    await expect(p.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
    console.log('ACTUAL_SUBJECT_MOCK_VISIBILITY_AND_LIFECYCLE');

    // Two distinct trainings in the same subject: the faulty one can be
    // paused without affecting its sibling or a submitted learner result.
    await patch('subjects',subject,{settings:{showBanks:true,lockBanksForNonSubscribers:true}});
    const makeTraining=async(code:string,trainingTitle:string,accessType:'inherit'|'free')=>{
      const headers=await adminHeaders();
      const created=await page.request.post('/api/v1/assessments',{headers,data:{code,ownerType:'platform',isVisible:true,
        version:{title:trainingTitle,pathId:path,subjectId:subject,accessType:'free',kind:'normal',normalMode:'practice',practiceFeedbackMode:'after_submission',optionLayout:'auto',passingScore:50,maxAttempts:5,showResultsReport:true,showAnswers:true,showExplanations:true,allowQuestionReview:true,presentation:{}},
        questions:[{questionId:question,questionVersion:1,sortOrder:1,points:1}]}});
      expect(created.status(),await created.text()).toBe(201);
      let assessment=(await created.json()).assessment;
      for(const status of ['pending_review','approved']){
        const workflow=await page.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers,data:{expectedRevision:assessment.revision,status,reviewerNotes:''}});
        expect(workflow.status(),await workflow.text()).toBe(200);assessment=(await workflow.json()).assessment;
      }
      const publication=await page.request.post('/api/v1/assessments/'+assessment.id+'/publication',{headers,data:{expectedRevision:assessment.revision,published:true}});
      expect(publication.status(),await publication.text()).toBe(200);assessment=(await publication.json()).assessment;
      const placed=await page.request.post('/api/v1/assessments/'+assessment.id+'/placements',{headers,data:{expectedPublishedVersion:assessment.publishedVersion,pathId:path,subjectId:subject,slot:'training',accessType,isVisible:true}});
      expect(placed.status(),await placed.text()).toBe(201);
      return {id:assessment.id,placementId:(await placed.json()).placement.id,title:trainingTitle};
    };
    const faulty=await makeTraining('LIVE-TRAINING-PAUSE','تدريب قابل للإيقاف','inherit');
    const otherTraining=await makeTraining('LIVE-TRAINING-SIBLING','تدريب مستقل مجاور','free');
    const staffTrainingURL='/admin-dashboard/taxonomy?tab=subjects&subject='+subject+'&subjectTab=questions';
    await page.goto(staffTrainingURL);
    const faultyCard=page.getByRole('article').filter({hasText:faulty.title});
    const siblingCard=page.getByRole('article').filter({hasText:otherTraining.title});
    const trainingRows=async()=>{
      const response=await p.request.get('/api/v1/assessment-placements/available?pathId='+path+'&subjectId='+subject+'&slot=training');
      expect(response.status(),await response.text()).toBe(200);return (await response.json()).items;
    };
    const trainingRow=async(id:string)=>(await trainingRows()).find((x:{placementId:string})=>x.placementId===id);
    await expect(faultyCard.getByText('ضمن باقة',{exact:true})).toBeVisible();
    expect(await trainingRow(faulty.placementId)).toMatchObject({accessAllowed:false,accessType:'package'});
    await expect(siblingCard.getByText('مجاني',{exact:true})).toBeVisible();
    expect(await trainingRow(otherTraining.placementId)).toMatchObject({accessAllowed:true,accessType:'free'});
    await faultyCard.getByRole('button',{name:'جعله مجانيًا ('+faulty.title+')',exact:true}).click();
    await expect(faultyCard.getByText('مجاني',{exact:true})).toBeVisible();
    const trainingURL='/category/'+path+'?subject='+subject+'&tab=questions';
    await p.goto(trainingURL);
    const learnerTraining=p.getByRole('article').filter({has:p.getByRole('heading',{name:faulty.title,exact:true})});
    await expect(learnerTraining).toBeVisible();
    const trainingStarted=p.waitForResponse(r=>r.url().endsWith('/assessment-placements/'+faulty.placementId+'/start')&&r.request().method()==='POST');
    await learnerTraining.getByRole('button',{name:'ابدأ التدريب',exact:true}).click();
    expect([200,201]).toContain((await trainingStarted).status());
    await p.getByRole('button',{name:'أ نعم',exact:true}).click();
    await p.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
    await p.getByRole('button',{name:'نعم، قم بالتسليم',exact:true}).click();
    await expect(p.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
    const trainingResult=p.url();
    await faultyCard.getByRole('button',{name:'إخفاء ('+faulty.title+')',exact:true}).click();
    await expect(faultyCard.getByText('مخفي',{exact:true})).toBeVisible();
    await page.reload();
    await expect(faultyCard.getByText('مخفي',{exact:true})).toBeVisible();
    expect(await trainingRow(faulty.placementId)).toBeUndefined();
    expect(await trainingRow(otherTraining.placementId)).toMatchObject({accessAllowed:true,canStart:true});
    const learnerHeaders={'X-CSRF-Token':(await(await p.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    for(const url of ['/api/v1/assessment-placements/'+faulty.placementId+'/start','/api/v1/assessments/'+faulty.id+'/attempts']){
      const blocked=await p.request.post(url,{headers:learnerHeaders,data:{startKey:crypto.randomUUID()}});
      expect([403,404,409]).toContain(blocked.status());
    }
    await p.goto(trainingURL);
    await expect(learnerTraining).toHaveCount(0);
    await expect(p.getByRole('heading',{name:otherTraining.title,exact:true})).toBeVisible();
    await p.goto(trainingResult);
    await expect(p.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
    await faultyCard.getByRole('button',{name:'إظهار ('+faulty.title+')',exact:true}).click();
    await expect(faultyCard.getByText('ظاهر',{exact:true})).toBeVisible();
    expect(await trainingRow(faulty.placementId)).toMatchObject({accessAllowed:true,canStart:true});
    await page.goto(adminURL);
    await page.getByLabel('تبويب "التدريب وبنك الأسئلة"',{exact:true}).uncheck();
    await save({showBanks:false});
    await p.goto(trainingURL);
    await expect(space.getByRole('button',{name:'التدريب',exact:true})).toHaveCount(0);
    await expect(learnerTraining).toHaveCount(0);
    // Tab visibility is presentation only, not a revocation of valid access.
    expect(await trainingRow(otherTraining.placementId)).toMatchObject({accessAllowed:true});
    console.log('ACTUAL_TRAINING_INHERITED_ACCESS_HIDE_RESTORE_AND_HISTORY');
  }finally{await student.close();}
});
