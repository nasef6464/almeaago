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
  skills: Array<{ id: string; subjectId: string; code: string; status: string; kind: string; parentSkillId?: string }>;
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
    let bootstrap = await bootstrapResponse.json() as TaxonomyBootstrap;
    expect(bootstrap.snapshot).toMatch(/^tax-v1-[0-9a-f]{64}$/);
    // Use the isolated seed's exact trainer scope for the real row assignment.
    const path = bootstrap.paths.find((candidate) => candidate.status === 'active' && candidate.code.toLowerCase() === 'qudrat');
    const subject = path && bootstrap.subjects.find((candidate) => candidate.status === 'active' &&
      candidate.pathId === path.id && candidate.code.toUpperCase() === 'QNT');
    if (!path || !subject) throw new Error('No active path/subject in the seeded taxonomy');
    const headers={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const suffix=Date.now().toString(36).toUpperCase();
    // This disposable database is shared with later school journeys; use unique display names as well as codes.
    async function createSkill(label:string,kind:'main'|'sub',parentSkillId?:string) {
      const response=await page.request.post('/api/v1/taxonomy/admin/skills',{headers,data:{subjectId:subject!.id,code:'QFP-'+label+'-'+suffix,name:'مهارة تجريبية '+kind+' '+label+' '+suffix,kind,...(parentSkillId?{parentSkillId}:{})}});
      expect(response.status()).toBe(201);
      return (await response.json()).skill as {id:string;code:string};
    }
    const main = await createSkill('A','main'), skill = await createSkill('A1','sub',main.id), other = await createSkill('B','main');
    bootstrap = await (await page.request.get('/api/v1/taxonomy/admin/bootstrap')).json() as TaxonomyBootstrap;
    await page.reload({waitUntil:'domcontentloaded'});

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
        explanation: 'الناتج ٥: $\\frac{25}{5}=5$ ومثال علمي $\\almeaaLTR{\\ce{H2O}}$',
        presentation: { optionLabelStyle: 'latin', mathDirection: 'rtl', numericStyle:'context' },
        source: { documentCode, sourceItemId: documentCode + '-TEXT-1', printedPageNumber: 1, printedQuestionNumber: 1 },
      }],
    };

    await page.getByRole('button', { name: 'الاستيراد الجماعي' }).click();
    await expect(page.getByRole('region', { name: 'استيراد الأسئلة' })).toBeVisible();
    const previewInput = page.getByLabel('عناصر الدفعة بصيغة JSON');
    const previewError = page.getByTestId('import-preview-error');
    for (const invalid of ['[null]', JSON.stringify(Array.from({length:101},(_,i)=>({questionCode:'SYNTH-PREVIEW-'+i,version:{}})))]) {
      await previewInput.fill(invalid);
      await expect(previewError).toBeVisible();
      await expect(page.getByTestId('question-import-item-review')).toHaveCount(0);
      await expect(page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'})).toBeDisabled();
      await expect(previewInput).toHaveValue(invalid);
    }
    console.log('ACTUAL_FACTORY_PREVIEW_BOUNDARY');

    await page.getByLabel('استيراد ملف JSON').setInputFiles({
      name: 'qf7-live-package.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pkg), 'utf8'),
    });
    const textarea = page.getByLabel('عناصر الدفعة بصيغة JSON');
    await expect(textarea).toHaveValue(new RegExp(questionCode));
    const adapted = JSON.parse(await textarea.inputValue()) as Array<{ questionCode: string; version: { sourceMeta: Record<string, unknown>; skillLinks: unknown[] } }>;
    expect(adapted).toHaveLength(1);
    expect(adapted[0].questionCode).toBe(questionCode);
    expect(adapted[0].version.skillLinks).toEqual([{skillId:main.id,relationType:"main"},{skillId:skill.id,relationType:"sub"}]);
    expect(adapted[0].version.sourceMeta).toMatchObject({ externalClientKey: 'live-1', documentCode, sourceItemId: documentCode + '-TEXT-1' });
    expect(adapted[0].version.sourceMeta).not.toHaveProperty('imageHash');
    expect(adapted[0].version.sourceMeta).not.toHaveProperty('pdfPageIndex');
    expect(adapted[0].version.sourceMeta.learnerPresentation).toMatchObject({optionLabelStyle:'latin',mathDirection:'rtl',numericStyle:'context'});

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

    const originalDraft = await textarea.inputValue();
    await page.getByLabel('استيراد ملف JSON').setInputFiles({
      name: 'stale-package.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...pkg,taxonomySnapshot:'stale'}),'utf8'),
    });
    await expect(page.getByText(/snapshot_mismatch.*البصمة الحالية/)).toContainText(kit.taxonomySnapshot);
    await expect(textarea).toHaveValue(originalDraft);
    await expect(page.getByRole('button',{name:'استيراد الدفعة للمراجعة'})).toBeDisabled();
    await page.getByLabel('استيراد ملف JSON').setInputFiles({
      name: 'current-package.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg),'utf8'),
    });
    await expect(page.getByText(/snapshot_mismatch.*البصمة الحالية/)).toHaveCount(0);
    await page.getByLabel('تطبيق المهارة الرئيسية جماعيًا').selectOption(other.id);
    await page.getByRole('button',{name:'تطبيق المهارة',exact:true}).click();
    await expect(page.getByText(/لم تُعدّل الدفعة: توجد مهارات فرعية/)).toBeVisible();
    await expect(textarea).toHaveValue(originalDraft);
    // A compatible bulk selection preserves both links exactly.
    await page.getByLabel('تطبيق المهارة الرئيسية جماعيًا').selectOption(main.id);
    await page.getByRole('button',{name:'تطبيق المهارة',exact:true}).click();
    expect(JSON.parse(await textarea.inputValue())[0].version.skillLinks).toEqual(adapted[0].version.skillLinks);
    const batchId = 'QF7LIVE-' + Date.now().toString(36).toUpperCase();
    await page.getByLabel('معرف دفعة الاستيراد').fill(batchId.toLowerCase());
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
    expect(dryResponse.request().postDataJSON().batchId).toBe(batchId);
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
    const batchStatus = page.getByTestId('question-import-batch-status');
    await expect(batchStatus).toContainText(batchId);
    await page.getByLabel('معرف دفعة الاستيراد').fill(batchId + '-OTHER');
    await expect(batchStatus).toHaveCount(0);
    await expect(page.getByRole('button',{name:'التراجع عن الدفعة'})).toHaveCount(0);
    await page.getByLabel('معرف دفعة الاستيراد').fill(batchId);
    await expect(batchStatus).toHaveCount(0);
    await page.getByRole('button',{name:'فحص حالة الدفعة'}).click();
    await expect(batchStatus).toContainText(batchId);
    await expect(batchStatus).toContainText('imported');
    console.log('ACTUAL_FACTORY_CURRENT_BATCH_AND_CANONICAL_CHECK');
    const visualReads: number[] = [];
    const collectVisual = (req: import('@playwright/test').Request) => {
      if (!req.url().includes('/api/v1/questions/import-similarity-candidates?')) return;
      const query = new URL(req.url()).searchParams;
      expect(req.method()).toBe('GET');
      expect(query.get('limit')).toBe('100');
      visualReads.push(Number(query.get('offset') || '0'));
    };
    page.on('request', collectVisual);
    try {
      const visual = page.getByTestId('check-bank-similarity-btn');
      await visual.click();
      await expect(visual).toContainText('تم فحص');
      expect(visualReads.length).toBeGreaterThan(0);
      expect(visualReads.length).toBeLessThanOrEqual(5);
      expect(visualReads).toEqual(Array.from({length:visualReads.length},(_,index)=>index*100));
      console.log('ACTUAL_FACTORY_VISUAL_READ_BOUND');
    } finally { page.off('request', collectVisual); }

    const assignmentRow = page.getByTestId('batch-workflow-row-' + questionCode);
    const saveAssignment = assignmentRow.getByRole('button', { name: 'حفظ الإسناد' });
    await expect(saveAssignment).toBeDisabled();
    const seededTrainerId = '018f0000-0000-7000-8000-000000000007';
    const staffSearchResponse = page.waitForResponse(r => r.url().includes('/api/v1/auth/admin/users?') && new URL(r.url()).searchParams.get('search') === 'coach@almeaa.com');
    await page.getByLabel('بحث المؤلف والمراجع').fill('coach@almeaa.com');
    await page.getByRole('button',{name:'بحث الموظفين',exact:true}).click();
    const people = await staffSearchResponse;
    expect(people.status()).toBe(200);
    expect(new URL(people.url()).searchParams.get('limit')).toBe('20');
    await expect(assignmentRow.getByLabel('مؤلف ' + questionCode).locator('option[value="'+seededTrainerId+'"]')).toHaveCount(1);
    console.log('ACTUAL_FACTORY_STAFF_BOUNDED_SEARCH');

    await assignmentRow.getByLabel('مؤلف ' + questionCode).selectOption(seededTrainerId);
    const assignmentResponse = page.waitForResponse(r => r.url().endsWith('/assignment') && r.request().method() === 'PATCH');
    await saveAssignment.click();
    const assigned = await assignmentResponse;
    expect(assigned.status(), await assigned.text()).toBe(200);
    await expect(saveAssignment).toBeDisabled();
    await expect(assignmentRow.getByLabel('مؤلف ' + questionCode)).toHaveValue(seededTrainerId);
    console.log('ACTUAL_FACTORY_ROW_ASSIGNMENT_CANONICAL');



    const pendingListResponse = await page.request.get('/api/v1/questions?search=' + encodeURIComponent(questionCode) + '&page=1&limit=20');
    expect(pendingListResponse.status()).toBe(200);
    const pendingListBody = await pendingListResponse.json() as { items: Array<{ id: string; questionCode: string; workflowStatus: string }> };
    const pendingItem = pendingListBody.items.find((item) => item.questionCode === questionCode);
    expect(pendingItem?.workflowStatus).toBe('pending_review');
    if (!pendingItem) throw new Error('Imported question id was not returned by the admin list');

    const pendingStaff = await (await page.request.get('/api/v1/questions/'+pendingItem.id+'/staff')).json();
    expect(pendingStaff.question.workflowStatus).toBe('pending_review');
    expect(pendingStaff.question.assignedTeacherId).toBe(seededTrainerId);
    expect(pendingStaff.question.skillLinks).toEqual(expect.arrayContaining(adapted[0].version.skillLinks));
    expect(pendingStaff.question.skillLinks).toHaveLength(2);
    console.log('ACTUAL_FACTORY_SUBSKILL_IMPORT: canonical main+sub, dry-run PASS, imported pending_review');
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
    expect((reviewerBody.question as unknown as {learnerPresentation:unknown}).learnerPresentation).toMatchObject({optionLabelStyle:'latin',mathDirection:'rtl',numericStyle:'context'});
    expect(reviewerBody.question.version.correctOptionIndex).toBe(1);
    expect(reviewerBody.question.version.explanation).toBe('الناتج ٥: $\\frac{25}{5}=5$ ومثال علمي $\\almeaaLTR{\\ce{H2O}}$');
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
    expect(learnerBody.question.learnerPresentation).toMatchObject({ optionLabelStyle: 'latin', mathDirection: 'rtl', numericStyle:'context' });
    expect(Object.keys(learnerBody.question.learnerPresentation as object).every((key) =>
      ['questionNumber','showQuestionNumber','showOptionLabels','showOptionText','optionLabelStyle','optionLabels','mathDirection','numericStyle'].includes(key))).toBe(true);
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
    // Independent NAFES-style path/subject on the disposable database.
    // Retain the original bilingual RTL fixture above and exercise the
    // explicit LTR compatibility override through export, import, review and learner exam.
    const nafesHeaders={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const createTaxon=async(kind:string,body:Record<string,unknown>)=>{
      const r=await page.request.post('/api/v1/taxonomy/admin/'+kind,{headers:nafesHeaders,data:body});
      expect(r.status(),await r.text()).toBe(201);return (await r.json())[kind.slice(0,-1)] as {id:string;code:string};
    };
    const nafesPath=await createTaxon('paths',{code:'NAFES-'+suffix,name:'نافس تجريبي'});
    const nafesSubject=await createTaxon('subjects',{pathId:nafesPath.id,code:'MATH3M',name:'رياضيات ثالث متوسط تجريبي'});
    const nafesMain=await createTaxon('skills',{subjectId:nafesSubject.id,code:'NAF-MAIN-'+suffix,name:'الأعداد',kind:'main'});
    const nafesSub=await createTaxon('skills',{subjectId:nafesSubject.id,code:'NAF-SUB-'+suffix,name:'المتباينات',kind:'sub',parentSkillId:nafesMain.id});
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByLabel('مسار فلتر الأسئلة').selectOption(nafesPath.id);
    await page.getByLabel('مادة فلتر الأسئلة').selectOption(nafesSubject.id);
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
    await page.getByRole('button',{name:'تصدير الحزمة'}).click();
    const [nafesDownload]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'تنزيل حزمة التأليف (JSON)'}).click()]);
    const nafesKit=JSON.parse(await readFile((await nafesDownload.path())!,'utf8')) as LiveKit;
    expect(nafesKit.presentationDefault).toMatchObject({optionLabelStyle:'arabic',mathDirection:'rtl'});
    const nafesDocument='NAF'+suffix.slice(-8);
    const nafesCode=nafesKit.codePrefix+'-'+nafesDocument+'-P001-Q01';
    const stem='حدد المتباينة س < −٦ ثم ٦ > س > −٤.';
    const rtlCode=nafesKit.codePrefix+'-'+nafesDocument+'-P001-Q02';
    const rtlStem='العدد الكسري $٢٣\\frac{٣}{٤}$ والأس $٣^{٥}$ ثم ٥^-٥ في المثال التجريبي.';
    const rtlOpts=['<bdi dir="ltr">&gt;</bdi>','٠,٠٥̅','$\\overleftarrow{\\text{س ص}}$','$س < −٦$'];

    const opts=['س ≤ −٦','٠,٠٥̅','−٤','س ≥ −٦'];
    const nafesPackage={schemaVersion:1,taxonomySnapshot:nafesKit.taxonomySnapshot,items:[{
      clientKey:'nafes-live-1',skillCode:nafesSub.code,presentation:{mathDirection:'ltr'},text:stem,options:opts,correctOptionIndex:0,explanation:'شرح تجريبي مستقل.',
      source:{documentCode:nafesDocument,sourceItemId:nafesDocument+'-TEXT-1',printedPageNumber:1,printedQuestionNumber:1},
    },{
      clientKey:'nafes-live-2',skillCode:nafesSub.code,text:rtlStem,options:rtlOpts,correctOptionIndex:0,explanation:'شرح عربي تجريبي.',
      source:{documentCode:nafesDocument,sourceItemId:nafesDocument+'-TEXT-2',printedPageNumber:1,printedQuestionNumber:2},
    }]};
    await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
    await page.getByLabel('استيراد ملف JSON').setInputFiles({name:'nafes-live.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(nafesPackage))});
    await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue(new RegExp(nafesCode));
    const nafDraft=page.getByLabel('عناصر الدفعة بصيغة JSON');
    const importedDraft=JSON.parse(await nafDraft.inputValue());
    expect(importedDraft[1].version.sourceMeta.learnerPresentation).toMatchObject({optionLabelStyle:'arabic',mathDirection:'rtl'});
    // Real ingestion of legacy title-case is normalized on write; no existing data is rewritten.
    importedDraft[1].version.difficulty='Easy';
    await nafDraft.fill(JSON.stringify(importedDraft,null,2));

    await page.getByLabel('معرف دفعة الاستيراد').fill('NAFES-'+suffix);
    const nafDry=page.waitForResponse(r=>r.url().endsWith('/api/v1/questions/import-batches')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
    const nafDryRes=await nafDry;expect(nafDryRes.status(),await nafDryRes.text()).toBe(200);
    expect((await nafDryRes.json())).toMatchObject({status:'PASS',prepared:2});
    expect(nafDryRes.request().postDataJSON().items[0].version.skillLinks).toEqual([{skillId:nafesMain.id,relationType:'main'},{skillId:nafesSub.id,relationType:'sub'}]);
    const nafWrite=page.waitForResponse(r=>r.url().endsWith('/api/v1/questions/import-batches')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'استيراد الدفعة للمراجعة'}).click();
    const nafWritten=await nafWrite;expect(nafWritten.status(),await nafWritten.text()).toBe(201);
    const nafResult=(await(await page.request.get('/api/v1/questions?search='+encodeURIComponent(nafesCode)+'&page=1&limit=20')).json()).items.find((x:{questionCode:string})=>x.questionCode===nafesCode);
    expect(nafResult.workflowStatus).toBe('pending_review');expect(nafResult.currentVersion).toBe(1);
    const rtlResult=(await(await page.request.get('/api/v1/questions?search='+encodeURIComponent(rtlCode)+'&page=1&limit=20')).json()).items.find((x:{questionCode:string})=>x.questionCode===rtlCode);
    expect(rtlResult.workflowStatus).toBe('pending_review');expect(rtlResult.currentVersion).toBe(1);
    const rtlStaff=(await(await page.request.get('/api/v1/questions/'+rtlResult.id+'/staff')).json()).question;
    expect(rtlStaff.version.difficulty).toBe('easy');
    expect(rtlStaff.version.text).toBe(rtlStem);
    expect(rtlStaff.learnerPresentation).toMatchObject({optionLabelStyle:'arabic',mathDirection:'rtl'});
    expect(rtlStaff.options[0].text).toBe('<bdi dir="ltr">&gt;</bdi>');
    expect((await studentPage.request.get('/api/v1/questions/'+rtlResult.id)).status()).toBe(404);

    expect((await studentPage.request.get('/api/v1/questions/'+nafResult.id)).status()).toBe(404);
    await page.getByRole('tab',{name:'بنك الأسئلة'}).click();await page.getByLabel('بحث بنك الأسئلة').fill(nafesCode);
    const nafRow=page.getByRole('row').filter({hasText:nafesCode});
    await nafRow.getByRole('button',{name:'فتح وتفاصيل'}).click();
    const mod=page.getByRole('dialog',{name:'مراجعة وتعديل عرض السؤال'});
    const preview=mod.locator('.learner-question-preview');
    const assertMath=async(root:import('@playwright/test').Locator)=>{
      for(const value of ['س < −٦','٦ > س > −٤','س ≤ −٦','−٤','س ≥ −٦']){
        const atom=root.locator('bdi.question-ltr-notation').filter({hasText:new RegExp('^'+value+'$')}).first();
        await expect(atom).toBeVisible();
        const xs=await atom.evaluate(element=>{const n=element.firstChild!;return Array.from(n.textContent!).flatMap((c,i)=>{if(c===' ')return [];const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+1);return [r.getBoundingClientRect().left];});});
        expect(xs).toEqual([...xs].sort((a,b)=>a-b));
      }
      const over=root.locator('.question-repeating-digits').first();await expect(over).toHaveText('٥');await expect(over).toHaveCSS('text-decoration-line','overline');
    };
    for(const width of [390,820,1440]){await page.setViewportSize({width,height:900});await assertMath(preview);}
    await mod.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
    const nafApproval=page.waitForResponse(r=>r.url().includes('/workflow')&&r.request().method()==='PATCH');
    await nafRow.getByRole('button',{name:'اعتماد '+nafesCode,exact:true}).click();expect((await nafApproval).status()).toBe(200);
    // The canonical default is now exercised on the real second item.
    const assertRTLMath=async(root:import('@playwright/test').Locator)=>{
      const whole=root.locator('.almeaa-rtl-num').filter({hasText:/^٢٣$/}).first();
      const frac=root.locator('.almeaa-rtl-frac').first();
      await expect(whole).toBeVisible();await expect(frac.locator('.almeaa-rtl-frac-num')).toHaveText('٣');
      await expect(frac.locator('.almeaa-rtl-frac-den')).toHaveText('٤');
      expect((await whole.boundingBox())!.x).toBeGreaterThan((await frac.boundingBox())!.x);
      const base=root.locator('.almeaa-rtl-scripts-base').first(),sup=root.locator('.almeaa-rtl-sup').first();
      await expect(base).toHaveText('٣');await expect(sup).toHaveText('٥');
      expect((await base.boundingBox())!.x).toBeGreaterThan((await sup.boundingBox())!.x);
      const signedBase=root.locator('.almeaa-rtl-scripts-base').nth(1),signedSup=root.locator('.almeaa-rtl-sup').nth(1);
      await expect(signedBase).toHaveText('٥');await expect(signedSup).toHaveText('-٥');
      const signedBaseBox=(await signedBase.boundingBox())!,signedSupBox=(await signedSup.boundingBox())!;
      expect(signedBaseBox.x).toBeGreaterThan(signedSupBox.x);
      // Compare the raised script centre and lower edge, not font ascenders.
      expect(signedSupBox.y+signedSupBox.height/2).toBeLessThan(signedBaseBox.y+signedBaseBox.height/2);
      expect(signedSupBox.y+signedSupBox.height).toBeLessThan(signedBaseBox.y+signedBaseBox.height);
      const standalone=root.locator('bdi[dir=ltr]').filter({hasText:/^>$/}).first();
      await expect(standalone).toBeVisible();await expect(standalone).toHaveCSS('direction','ltr');
      const period=root.locator('.question-repeating-digits').first();await expect(period).toHaveText('٥');await expect(period).toHaveCSS('text-decoration-line','overline');
      const arrow=root.locator('.almeaa-rtl-decoration--overleftarrow').first();
      await expect(arrow).toHaveText('س ص');
      const mark=await arrow.locator('.almeaa-rtl-decoration-mark').boundingBox();
      const label=await arrow.locator(':scope > span').last().boundingBox();
      expect(mark!.y+mark!.height).toBeLessThan(label!.y);
      const rel=root.locator('.almeaa-rtl-row').filter({hasText:'س'}).filter({hasText:'−٦'}).last();
      await expect(rel).toBeVisible();await expect(rel.locator('.almeaa-rtl-op')).toHaveText(['<','−']);
      const xs=await rel.locator(':scope > span').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().left));
      expect(xs).toEqual([...xs].sort((a,b)=>b-a));
    };
    await page.getByLabel('بحث بنك الأسئلة').fill(rtlCode);
    const rtlRow=page.getByRole('row').filter({hasText:rtlCode});
    await rtlRow.getByRole('button',{name:'فتح وتفاصيل'}).click();
    const rtlModal=page.getByRole('dialog',{name:'مراجعة وتعديل عرض السؤال'});
    for(const width of [390,820,1440]){await page.setViewportSize({width,height:900});await assertRTLMath(rtlModal.locator('.learner-question-preview'));}
    await rtlModal.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
    const rtlApproval=page.waitForResponse(r=>r.url().includes('/workflow')&&r.request().method()==='PATCH');
    await rtlRow.getByRole('button',{name:'اعتماد '+rtlCode,exact:true}).click();expect((await rtlApproval).status()).toBe(200);
    const examHeaders={'X-CSRF-Token':(await(await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const examCreate=await page.request.post('/api/v1/assessments',{headers:examHeaders,data:{code:'NAFES-EX-'+suffix,ownerType:'platform',isVisible:true,
      version:{title:'اختبار نافس التجريبي',pathId:nafesPath.id,subjectId:nafesSubject.id,accessType:'free',kind:'normal',normalMode:'exam',optionLayout:'auto',passingScore:50,maxAttempts:1,showResultsReport:true,showAnswers:true,showExplanations:true,allowQuestionReview:true,presentation:{}},
      questions:[{questionId:nafResult.id,questionVersion:1,sortOrder:1,points:1},{questionId:rtlResult.id,questionVersion:1,sortOrder:2,points:1}]}});
    expect(examCreate.status(),await examCreate.text()).toBe(201);let nafExam=(await examCreate.json()).assessment;
    for(const status of ['pending_review','approved']){const wf=await page.request.post('/api/v1/assessments/'+nafExam.id+'/workflow',{headers:examHeaders,data:{expectedRevision:nafExam.revision,status,reviewerNotes:''}});expect(wf.status(),await wf.text()).toBe(200);nafExam=(await wf.json()).assessment;}
    const pub=await page.request.post('/api/v1/assessments/'+nafExam.id+'/publication',{headers:examHeaders,data:{expectedRevision:nafExam.revision,published:true}});expect(pub.status(),await pub.text()).toBe(200);
    await studentPage.goto('/assessments/'+nafExam.id+'/start');
    for(const width of [390,820,1440]){await studentPage.setViewportSize({width,height:900});await assertMath(studentPage.locator('body'));expect(await studentPage.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);}
    console.log('ACTUAL_NAFES_MATH_IMPORT_PREVIEW_LEARNER: explicit LTR + Arabic, synthetic inequalities and repeating decimal');
    await studentPage.getByRole('button',{name:'التالي',exact:true}).click();
    for(const width of [390,820,1440]){await studentPage.setViewportSize({width,height:900});await assertRTLMath(studentPage.locator('body'));expect(await studentPage.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);}
    console.log('ACTUAL_NAFES_CANONICAL_RTL_IMPORT_LEARNER: default RTL + Arabic, version1 source preserved, difficulty canonical, explicit LTR still works');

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
