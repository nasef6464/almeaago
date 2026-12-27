import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const LIVE = process.env.QF7_LIVE === '1';
const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is required when QF7_LIVE=1');
  return value;
};

type LiveKit = {
  taxonomySnapshot: string;
  codePrefix: string;
  scope: { pathId: string; subjectId: string };
  skills: Array<{ code: string }>;
  presentationDefault: Record<string, unknown>;
  packageContract: { example: Record<string, unknown> };
};
type TaxonomyBootstrap = {
  snapshot?: string;
  paths: Array<{ id: string; code: string; name: string; status: string }>;
  subjects: Array<{ id: string; pathId: string; code: string; name: string; status: string }>;
  skills: Array<{ id: string; subjectId: string; code: string; status: string }>;
};


async function loginFromUi(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 30000 });
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(password);
  const responsePromise = page.waitForResponse((response) =>
    response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 30000 });
}

test.describe('Real bilingual math JSON package journey (zero API mocks)', () => {
  test.skip(!LIVE, 'requires isolated Go API + PostgreSQL + Redis and QF7_LIVE=1');

  test('exports canonical kit, imports rich bilingual math, and publishes typed learner presentation without answers', async ({ page, browser, baseURL }, testInfo) => {
    test.setTimeout(240_000);
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(60_000);
    for (const key of ['PLAYWRIGHT_BASE_URL', 'E2E_API_TARGET']) {
      const url = new URL(required(key));
      expect(url.protocol).toBe('http:');
      expect(['127.0.0.1', 'localhost', '[::1]']).toContain(url.hostname);
    }
    const adminEmail = required('QF7_ADMIN_EMAIL');
    const studentEmail = required('QF7_STUDENT_EMAIL');
    const adminPassword = required('QF7_PASSWORD');

    await loginFromUi(page, adminEmail, adminPassword);
    await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('tab', { name: 'مصنع الأسئلة' })).toBeVisible({ timeout: 30000 });

    const bootstrapResponse = await page.request.get('/api/v1/taxonomy/admin/bootstrap');
    expect(bootstrapResponse.status()).toBe(200);
    const bootstrap = await bootstrapResponse.json() as TaxonomyBootstrap;
    expect(bootstrap.snapshot).toMatch(/^tax-v1-[0-9a-f]{64}$/);
    const path = bootstrap.paths.find((candidate) => candidate.status === 'active' &&
      bootstrap.subjects.some((subject) => subject.status === 'active' && subject.pathId === candidate.id &&
        bootstrap.skills.some((skill) => skill.status === 'active' && skill.subjectId === subject.id)));
    const subject = path && bootstrap.subjects.find((candidate) => candidate.status === 'active' &&
      candidate.pathId === path.id && bootstrap.skills.some((skill) => skill.status === 'active' && skill.subjectId === candidate.id));
    const skill = subject && bootstrap.skills.find((candidate) => candidate.status === 'active' && candidate.subjectId === subject.id);
    if (!path || !subject || !skill) throw new Error('No active path/subject/skill in the seeded taxonomy');

    await expect(page.getByLabel('مسار فلتر الأسئلة').locator('option[value="' + path.id + '"]')).toHaveCount(1, { timeout: 30000 });
    await page.getByLabel('مسار فلتر الأسئلة').selectOption(path.id);
    await expect(page.getByLabel('مادة فلتر الأسئلة').locator('option[value="' + subject.id + '"]')).toHaveCount(1, { timeout: 30000 });
    await page.getByLabel('مادة فلتر الأسئلة').selectOption(subject.id);

    await page.getByRole('tab', { name: 'مصنع الأسئلة' }).click();
    await page.getByRole('button', { name: 'تصدير الحزمة' }).click();
    await expect(page.getByRole('region', { name: 'تصدير حزمة المصنع' })).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'تنزيل حزمة التأليف (JSON)' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^almeaa-question-factory-.+\.json$/);
    const downloadedPath = await download.path();
    expect(downloadedPath).not.toBeNull();
    const kit = JSON.parse(await readFile(downloadedPath!, 'utf8')) as LiveKit;
    expect(kit.scope).toMatchObject({ pathId: path.id, subjectId: subject.id });
    expect(kit.taxonomySnapshot).toBe(bootstrap.snapshot);
    expect(kit.skills[0]?.code).toBeTruthy();

    const documentCode = 'QF7LIVE' + Date.now().toString(36).toUpperCase().slice(-5);
    const questionCode = kit.codePrefix + '-' + documentCode + '-P001-Q01';
    const example = structuredClone(kit.packageContract.example);
    const pkg = {
      schemaVersion: 1,
      taxonomySnapshot: kit.taxonomySnapshot,
      items: [{
        ...example,
        clientKey: 'live-1',
        skillCode: skill.code,
        text: '<p dir="rtl" lang="ar"><strong>احسب</strong> ٢٥ و25: $\\frac{25}{5}$</p><p dir="ltr" lang="en">Compute $\\sqrt{25}$.</p><table><tr><td>٢٥</td><td>25</td></tr></table>',
        options: ['$\\sqrt{16}$', '٥', '$2^{2}$'],
        correctOptionIndex: 1,
        explanation: 'الناتج ٥: $\\frac{25}{5}=5$',
        presentation: { optionLabelStyle: 'latin', mathDirection: 'rtl' },
        source: { documentCode, sourceItemId: documentCode + '-TEXT-1', printedPageNumber: 1, printedQuestionNumber: 1 },
      }],
    };

    await page.getByRole('button', { name: 'الاستيراد الجماعي' }).click();
    await expect(page.getByRole('region', { name: 'استيراد الأسئلة' })).toBeVisible();
    await page.getByLabel('استيراد ملف JSON').setInputFiles({
      name: 'qf7-live-package.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pkg), 'utf8'),
    });
    const textarea = page.getByLabel('عناصر الدفعة بصيغة JSON');
    await expect(textarea).toHaveValue(new RegExp(questionCode));
    const adapted = JSON.parse(await textarea.inputValue()) as Array<{ questionCode: string; version: { sourceMeta: Record<string, unknown>; skillLinks: unknown[] } }>;
    expect(adapted).toHaveLength(1);
    expect(adapted[0].questionCode).toBe(questionCode);
    expect(adapted[0].version.sourceMeta).toMatchObject({ externalClientKey: 'live-1', documentCode, sourceItemId: documentCode + '-TEXT-1' });
    expect(adapted[0].version.sourceMeta).not.toHaveProperty('imageHash');
    expect(adapted[0].version.sourceMeta).not.toHaveProperty('pdfPageIndex');
    expect(adapted[0].version.sourceMeta.learnerPresentation).toMatchObject({optionLabelStyle:'latin',mathDirection:'rtl'});

    const csrfResponse = await page.request.get('/api/v1/auth/csrf');
    expect(csrfResponse.status()).toBe(200);
    const csrf = (await csrfResponse.json() as { csrfToken: string }).csrfToken;
    const staleSnapshotResponse = await page.request.post('/api/v1/questions/import-batches', {
      headers: { 'X-CSRF-Token': csrf },
      data: { batchId: 'QF8STALE-' + Date.now().toString(36).toUpperCase(), dryRun: true, taxonomySnapshot: 'tax-v1-stale', items: adapted },
    });
    const staleSnapshotStatus = staleSnapshotResponse.status();
    expect(staleSnapshotStatus).toBe(400);
    const staleSnapshotBody = await staleSnapshotResponse.json() as { status: string; issues: Array<{ code: string }> };
    expect(staleSnapshotBody.status).toBe('INVALID');
    expect(staleSnapshotBody.issues.map((issue) => issue.code)).toContain('TAXONOMY_SNAPSHOT_MISMATCH');

    const batchId = 'QF7LIVE-' + Date.now().toString(36).toUpperCase();
    await page.getByLabel('معرف دفعة الاستيراد').fill(batchId);
    const dryResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/questions/import-batches') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'فحص الدفعة قبل الاستيراد' }).click();
    const dryResponse = await dryResponsePromise;
    expect(dryResponse.status()).toBe(200);
    const dryBody = await dryResponse.json() as { status: string; requested: number; prepared: number; issues: unknown[] };
    expect(dryBody.status).toBe('PASS');
    expect(dryBody.requested).toBe(1);
    expect(dryBody.prepared).toBe(1);
    expect(dryBody.issues).toEqual([]);
    expect(dryResponse.request().postDataJSON().taxonomySnapshot).toBe(kit.taxonomySnapshot);
    await expect(page.getByText('الدفعة جاهزة للاستيراد.', { exact: true })).toBeVisible();

    const writeResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/questions/import-batches') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'استيراد الدفعة للمراجعة' }).click();
    const writeResponse = await writeResponsePromise;
    expect(writeResponse.status()).toBe(201);
    const writeBody = await writeResponse.json() as { status: string; inserted: number; questionCodes: string[] };
    expect(writeBody.status).toBe('IMPORTED');
    expect(writeBody.inserted).toBe(1);
    expect(writeBody.questionCodes).toContain(questionCode);
    await expect(page.getByText('تم حفظ الدفعة كقيد مراجعة (pending_review).', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('qf7-live-imported-pending-review.png'), fullPage: true });

    const pendingListResponse = await page.request.get('/api/v1/questions?search=' + encodeURIComponent(questionCode) + '&page=1&limit=20');
    expect(pendingListResponse.status()).toBe(200);
    const pendingListBody = await pendingListResponse.json() as { items: Array<{ id: string; questionCode: string; workflowStatus: string }> };
    const pendingItem = pendingListBody.items.find((item) => item.questionCode === questionCode);
    expect(pendingItem?.workflowStatus).toBe('pending_review');
    if (!pendingItem) throw new Error('Imported question id was not returned by the admin list');

    const studentContext = await browser.newContext({ baseURL: baseURL || 'http://127.0.0.1:5280' });
    const studentPage = await studentContext.newPage();
    await loginFromUi(studentPage, studentEmail, adminPassword);
    const pendingLearnerResponse = await studentPage.request.get('/api/v1/questions/' + pendingItem.id);
    expect(pendingLearnerResponse.status()).toBe(404);

    await page.getByRole('tab', { name: 'بنك الأسئلة' }).click();
    await expect(page.getByLabel('بحث بنك الأسئلة')).toBeVisible();
    await page.getByLabel('بحث بنك الأسئلة').fill(questionCode);
    const row = page.getByRole('row').filter({ hasText: questionCode });
    await expect(row.first()).toBeVisible({ timeout: 30000 });
    await expect(row.first()).toContainText('بانتظار المراجعة');

    const approveResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/workflow') && response.request().method() === 'PATCH');
    await row.first().getByRole('button', { name: 'اعتماد ' + questionCode, exact: true }).click();
    const approveResponse = await approveResponsePromise;
    expect(approveResponse.status()).toBe(200);
    const approveBody = await approveResponse.json() as { question: { workflowStatus: string } };
    expect(approveBody.question.workflowStatus).toBe('approved');
    const reviewerResponse = await page.request.get('/api/v1/questions/' + pendingItem.id + '/staff');
    expect(reviewerResponse.status()).toBe(200);
    const reviewerBody = await reviewerResponse.json() as { question: { workflowStatus: string; version: { correctOptionIndex: number; explanation: string } } };
    expect(reviewerBody.question.workflowStatus).toBe('approved');
    expect((reviewerBody.question as unknown as {learnerPresentation:unknown}).learnerPresentation).toMatchObject({optionLabelStyle:'latin',mathDirection:'rtl'});
    expect(reviewerBody.question.version.correctOptionIndex).toBe(1);
    expect(reviewerBody.question.version.explanation).toBe('الناتج ٥: $\\frac{25}{5}=5$');
    await expect(page.getByText('تم تحديث حالة السؤال إلى «معتمد».', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('qf7-live-approved.png'), fullPage: true });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible({ timeout: 30000 });
    await page.getByLabel('بحث بنك الأسئلة').fill(questionCode);
    const persistedRow = page.getByRole('row').filter({ hasText: questionCode });
    await expect(persistedRow.first()).toBeVisible({ timeout: 30000 });
    await expect(persistedRow.first()).toContainText('معتمد');
    await page.screenshot({ path: testInfo.outputPath('qf7-live-approved-reloaded.png'), fullPage: true });

    for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    }
    await page.getByRole('tab', { name: 'بنك الأسئلة' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'مصنع الأسئلة' })).toHaveAttribute('aria-selected', 'true');

    const listResponse = await page.request.get('/api/v1/questions?search=' + encodeURIComponent(questionCode) + '&page=1&limit=20');
    expect(listResponse.status()).toBe(200);
    const listBody = await listResponse.json() as { items: Array<{ questionCode: string; workflowStatus: string }> };
    const saved = listBody.items.find((item) => item.questionCode === questionCode);
    expect(saved?.workflowStatus).toBe('approved');

    const learnerResponse = await studentPage.request.get('/api/v1/questions/' + pendingItem.id);
    expect(learnerResponse.status()).toBe(200);
    const learnerBody = await learnerResponse.json() as { question: Record<string, unknown> & { options: Array<{ text: string }> } };
    expect(learnerBody.question).toMatchObject({ id: pendingItem.id, questionCode, type: 'mcq', text: expect.stringContaining('<table') });
    expect(learnerBody.question.options.map((option) => option.text)).toEqual(['$\\sqrt{16}$', '٥', '$2^{2}$']);
    expect(learnerBody.question.learnerPresentation).toMatchObject({ optionLabelStyle: 'latin', mathDirection: 'rtl' });
    expect(Object.keys(learnerBody.question.learnerPresentation as object).every((key) =>
      ['questionNumber','showQuestionNumber','showOptionLabels','showOptionText','optionLabelStyle','optionLabels','mathDirection'].includes(key))).toBe(true);
    expect(learnerBody.question.text).toContain('٢٥ و25');
    expect(learnerBody.question.text).toContain('<strong>احسب</strong>');
    expect(learnerBody.question.text).toContain('dir="ltr" lang="en"');
    expect(learnerBody.question.text).toContain('$\\frac{25}{5}$');
    expect(learnerBody.question.text).toContain('$\\sqrt{25}$');
    console.log('RICH_PACKAGE_APPROVED_LEARNER',JSON.stringify({text:learnerBody.question.text,presentation:learnerBody.question.learnerPresentation??null,options:learnerBody.question.options}));
    for (const secretField of ['correctOptionIndex', 'explanation', 'hint', 'solvingStrategy', 'sourceMeta', 'aiContext', 'voiceExplanation', 'reviewerNotes']) {
      expect(learnerBody.question).not.toHaveProperty(secretField);
    }
    expect(JSON.stringify(learnerBody)).not.toContain('الناتج ٥: $\\frac{25}{5}=5$');
    expect((await studentPage.request.get('/api/v1/questions/' + pendingItem.id + '/staff')).status()).toBe(403);
    await studentContext.close();

    await writeFile(testInfo.outputPath('rich-package-live-result.json'), JSON.stringify({
      questionCode, batchId, taxonomySnapshot: kit.taxonomySnapshot,
      dryRunStatus: dryBody.status, writeStatus: writeBody.status, workflowStatus: approveBody.question.workflowStatus,
      pendingLearnerStatus: pendingLearnerResponse.status(), approvedLearnerStatus: learnerResponse.status(),
      studentStaffStatus: 403, reviewerStaffStatus: reviewerResponse.status(),
      staleSnapshotStatus,
    }, null, 2));
  });

});
