import { chromium } from '@playwright/test';

const BASE = process.env.REAL_STACK_URL || 'http://127.0.0.1:5173';
const parsedBase = new URL(BASE);
if (!['127.0.0.1', 'localhost', '::1'].includes(parsedBase.hostname)) {
  throw new Error(`BLOCKED: REAL_STACK_URL must target loopback only, got ${parsedBase.hostname}`);
}

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@almeaa.com';
const ADMIN_PASS = process.env.E2E_ADMIN_PASSWORD || 'Almeaa@2026';
const TRAINER_EMAIL = process.env.E2E_TRAINER_EMAIL || 'coach@almeaa.com';
const TRAINER_PASS = process.env.E2E_TRAINER_PASSWORD || 'Almeaa@2026';
const STUDENT_EMAIL = process.env.E2E_STUDENT_EMAIL || 'student@almeaa.com';
const STUDENT_PASS = process.env.E2E_STUDENT_PASSWORD || 'Almeaa@2026';

const QUDRAT_PATH_ID = '018f0000-0000-7000-a000-000000000001';
const QUANT_SUBJECT_ID = '018f0000-0000-7000-b000-000000000001';

function buildValidPdfBuffer(label) {
  const safe = String(label).replace(/[()\\]/g, '_');
  const stream = `BT /F1 14 Tf 72 720 Td (${safe}) Tj ET\n`;
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }
  const xrefPos = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'utf8');
}

const ADMIN_ROUTES = [
  '/admin-dashboard',
  '/admin-dashboard/questions',
  '/admin-dashboard/ai',
  '/admin-dashboard/operations',
  '/admin-dashboard/integrations',
  '/admin-dashboard/backups',
  '/admin-dashboard/announcements',
  '/admin-dashboard/content',
  '/admin-dashboard/taxonomy',
  '/admin-dashboard/assessments',
  '/admin-dashboard/commerce',
  '/admin-dashboard/users',
  '/admin-dashboard/schools',
  '/admin-dashboard/classroom',
  '/admin-dashboard/reports',
  '/admin-dashboard/notifications',
];

async function loginAs(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  const input = page.locator('#smart-login-input').first();
  await input.waitFor({ state: 'visible', timeout: 15000 });
  await input.fill(email);
  await page.locator('input[type="password"], input[name="password"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15000 });
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(400);
}

function attachMonitors(page, bucket) {
  page.on('pageerror', err => bucket.pageErrors.push({ url: page.url(), message: String(err) }));
  page.on('console', msg => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!(page.url().includes('/login') && text.includes('401'))) {
        bucket.consoleErrors.push({ url: page.url(), text });
      }
    }
  });
  page.on('response', res => {
    const status = res.status();
    const url = res.url();
    if (status >= 500) bucket.http500s.push({ page: page.url(), status, url });
    else if (status === 404 && url.includes('/api/')) bucket.api404s.push({ page: page.url(), status, url });
  });
}

const browser = await chromium.launch({ headless: true });
const report = {
  baseUrl: BASE,
  admin: {
    collectionCreated: false,
    collectionPersisted: false,
    collectionRenamed: false,
    pdfUploadedInEditor: false,
    threePdfsOrdered: false,
    toggledLibraryOnly: false,
    routes: [],
  },
  trainer: { loggedInUrl: '', hasTeacherRole: false, hasScopedPath: false, hasScopedSubject: false, adminActionBlocked: false },
  student: {
    loggedInUrl: '',
    visibleInTraining: false,
    visibleInTests: false,
    absentInMocks: false,
    visibleInLibrary: false,
    orderedCorrectly: false,
    pdfDownloadedOk: false,
    lockedUrlHidden: false,
    renamedVisible: false,
    hiddenAfterLibraryToggle: false,
  },
  pageErrors: [],
  consoleErrors: [],
  http500s: [],
  api404s: [],
};

try {
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const adminPage = await adminCtx.newPage();
  attachMonitors(adminPage, report);

  await loginAs(adminPage, ADMIN_EMAIL, ADMIN_PASS);
  const meAdmin = await (await adminPage.request.get(`${BASE}/api/v1/auth/me`)).json();
  if (!meAdmin?.user?.roles?.includes('admin')) {
    throw new Error(`Expected admin role, got ${JSON.stringify(meAdmin)}`);
  }

  // 1. Create Blue & Red shared collections via Question Bank UI
  await adminPage.goto(`${BASE}/admin-dashboard/questions`, { waitUntil: 'domcontentloaded' });
  await adminPage.getByRole('button', { name: 'إدارة البنوك' }).click();
  const prompt = adminPage.getByTestId('collections-scope-prompt');
  await prompt.waitFor({ state: 'visible', timeout: 10000 });
  await prompt.getByLabel('اختر المسار لإدارة البنوك').selectOption({ label: 'مسار القدرات العامة' });
  await prompt.getByLabel('اختر المادة لإدارة البنوك').selectOption({ label: 'الكمي' });

  const suffix = Date.now().toString().slice(-4);
  const blueName = `الأقسام الزرقاء (${suffix})`;
  const redName = `الأقسام الحمراء (${suffix})`;

  await adminPage.getByLabel('اسم البنك').fill(blueName);
  await adminPage.getByRole('checkbox', { name: 'التدريبات' }).check();
  await adminPage.getByRole('checkbox', { name: 'الاختبارات' }).check();
  await adminPage.getByRole('checkbox', { name: 'المكتبة' }).check();
  await adminPage.getByRole('button', { name: 'حفظ البنك' }).click();
  await adminPage.getByText('تم حفظ البنك وإعدادات ظهوره.').waitFor({ timeout: 10000 });
  report.admin.collectionCreated = true;

  await adminPage.getByLabel('إدارة بنوك المادة').selectOption('');
  await adminPage.getByLabel('اسم البنك').fill(redName);
  await adminPage.getByLabel('لون الوسم').selectOption('red');
  await adminPage.getByRole('checkbox', { name: 'التدريبات' }).uncheck();
  await adminPage.getByRole('checkbox', { name: 'الاختبارات' }).uncheck();
  await adminPage.getByRole('checkbox', { name: 'المكتبة' }).check();
  await adminPage.getByRole('button', { name: 'حفظ البنك' }).click();
  await adminPage.getByText('تم حفظ البنك وإعدادات ظهوره.').waitFor({ timeout: 10000 });

  await adminPage.reload({ waitUntil: 'domcontentloaded' });
  await adminPage.getByRole('button', { name: 'إدارة البنوك' }).click();
  const prompt2 = adminPage.getByTestId('collections-scope-prompt');
  await prompt2.getByLabel('اختر المسار لإدارة البنوك').selectOption({ label: 'مسار القدرات العامة' });
  await prompt2.getByLabel('اختر المادة لإدارة البنوك').selectOption({ label: 'الكمي' });
  const opts = await adminPage.getByLabel('إدارة بنوك المادة').locator('option').allTextContents();
  report.admin.collectionPersisted = opts.some(t => t.includes(blueName)) && opts.some(t => t.includes(redName));
  if (!report.admin.collectionPersisted) throw new Error('Collections did not persist after reload');

  // 2. Upload real PDF via LibraryEditorPanel UI, link to Blue + Red, save & approve 3 PDFs
  await adminPage.goto(`${BASE}/admin-dashboard/content?tab=library`, { waitUntil: 'domcontentloaded' });
  await adminPage.waitForTimeout(500);

  const pdf1Title = `الملف الأول (${suffix})`;
  const pdf2Title = `الملف الثاني (${suffix})`;
  const pdf3Title = `الملف الثالث المقفل (${suffix})`;

  // Create PDF 1 via actual LibraryEditorPanel UI + real file upload!
  await adminPage.getByRole('button', { name: 'إضافة للمكتبة' }).click();
  await adminPage.getByLabel('العنوان *').fill(pdf1Title);
  await adminPage.getByLabel('المسار *').selectOption(QUDRAT_PATH_ID);
  await adminPage.getByLabel('المادة *').selectOption(QUANT_SUBJECT_ID);
  const pdfBuffer = buildValidPdfBuffer(`Spec 35 local test ${suffix}`);
  await adminPage.getByLabel('رفع ملف PDF').setInputFiles({
    name: `spec35-${suffix}.pdf`,
    mimeType: 'application/pdf',
    buffer: pdfBuffer,
  });
  await adminPage.getByText(/تم رفع الملف بنجاح/).waitFor({ timeout: 15000 });
  report.admin.pdfUploadedInEditor = true;
  await adminPage.getByRole('checkbox', { name: 'الأعداد والعمليات' }).check();
  await adminPage.getByRole('checkbox', { name: blueName }).check();
  await adminPage.getByRole('checkbox', { name: redName }).check();
  await adminPage.getByRole('checkbox', { name: 'ظاهر على المنصة' }).check();
  await adminPage.getByRole('button', { name: 'حفظ' }).click();
  await adminPage.getByText('إدارة أقسام المكتبة').waitFor({ timeout: 15000 });

  // Create PDF 2 and PDF 3 (locked) via API and approve all 3
  const adminCsrf = (await (await adminPage.request.get(`${BASE}/api/v1/auth/csrf`)).json()).csrfToken;
  const colsRes = await (await adminPage.request.get(`${BASE}/api/v1/questions/collections?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}`)).json();
  const blueCol = colsRes.items.find(c => c.name === blueName);
  const redCol = colsRes.items.find(c => c.name === redName);
  if (!blueCol || !redCol) throw new Error('Blue or Red collection missing');

  for (const spec of [
    { title: pdf2Title, url: 'https://example.com/spec35-file2.pdf', locked: false, cols: [blueCol.id] },
    { title: pdf3Title, url: 'https://secret.example.com/spec35-locked3.pdf', locked: true, cols: [blueCol.id] },
  ]) {
    const cr = await adminPage.request.post(`${BASE}/api/v1/library`, {
      headers: { 'X-CSRF-Token': adminCsrf },
      data: {
        pathId: QUDRAT_PATH_ID, subjectId: QUANT_SUBJECT_ID, title: spec.title, description: spec.title,
        type: 'pdf', externalUrl: spec.url, isVisible: true, isLocked: spec.locked,
        skillIds: ['018f0000-0000-7000-c000-000000000001'], collectionIds: spec.cols, primaryAssetId: '',
      },
    });
    if (!cr.ok()) throw new Error(`Create ${spec.title} failed: ${cr.status()}`);
  }

  // Approve all 3 items
  const libList = await (await adminPage.request.get(`${BASE}/api/v1/library?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&limit=50`)).json();
  for (const title of [pdf1Title, pdf2Title, pdf3Title]) {
    const row = libList.items.find(i => i.title === title);
    if (!row) throw new Error(`Missing created item ${title}`);
    const sRes = await adminPage.request.patch(`${BASE}/api/v1/library/${row.id}/workflow`, {
      headers: { 'X-CSRF-Token': adminCsrf },
      data: { expectedRevision: row.revision, status: 'pending_review', reviewerNotes: '' },
    });
    const sItem = (await sRes.json()).item;
    await adminPage.request.patch(`${BASE}/api/v1/library/${row.id}/workflow`, {
      headers: { 'X-CSRF-Token': adminCsrf },
      data: { expectedRevision: sItem.revision, status: 'approved', reviewerNotes: 'spec35 ok' },
    });
  }

  // 3. Filter by Blue collection in ContentAdminPage and reorder via UI buttons!
  await adminPage.reload({ waitUntil: 'domcontentloaded' });
  await adminPage.locator('select').nth(0).selectOption(QUDRAT_PATH_ID);
  await adminPage.locator('select').nth(1).selectOption(QUANT_SUBJECT_ID);
  await adminPage.getByLabel('فلتر قسم المكتبة').selectOption(blueCol.id);
  const orderPanel = adminPage.getByTestId('library-collection-order');
  await orderPanel.waitFor({ state: 'visible', timeout: 10000 });
  // Move pdf1Title to top if not already first
  const upBtn = orderPanel.getByRole('button', { name: `رفع ${pdf1Title}` });
  while (await upBtn.isEnabled()) {
    await upBtn.click();
  }
  await orderPanel.getByRole('button', { name: 'حفظ ترتيب الملفات' }).click();
  await orderPanel.getByText('تم حفظ ترتيب الملفات في القسم.').waitFor({ timeout: 10000 });
  report.admin.threePdfsOrdered = true;

  // 4. Walk all 16 admin routes at 1440 / 820 / 390 RTL
  for (const route of ADMIN_ROUTES) {
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await adminPage.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await adminPage.locator('h1, h2, main').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    await adminPage.waitForTimeout(700);
    const hasHeading = (await adminPage.locator('h1, h2, [role="heading"]').count()) > 0;
    const textLen = await adminPage.evaluate(() => document.body.innerText.trim().length);
    const overflow1440 = await adminPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    await adminPage.setViewportSize({ width: 820, height: 1180 });
    await adminPage.waitForTimeout(150);
    const overflow820 = await adminPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.waitForTimeout(150);
    const overflow390 = await adminPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    report.admin.routes.push({ route, hasHeading, textLen, overflow1440, overflow820, overflow390 });
  }

  // 5. Student real login & full Spec 35 cross-surface verification
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const studentPage = await studentCtx.newPage();
  attachMonitors(studentPage, report);

  await loginAs(studentPage, STUDENT_EMAIL, STUDENT_PASS);
  report.student.loggedInUrl = studentPage.url();

  // Training tab shows Blue, not Red
  await studentPage.goto(`${BASE}/learning?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&tab=questions`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: blueName }).waitFor({ state: 'visible', timeout: 10000 });
  report.student.visibleInTraining = true;
  if ((await studentPage.getByRole('button', { name: redName }).count()) > 0) {
    throw new Error('Red collection should not appear in training when showPractice=false');
  }

  // Exams tab shows Blue
  await studentPage.goto(`${BASE}/learning?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&tab=exams`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: blueName }).waitFor({ state: 'visible', timeout: 10000 });
  report.student.visibleInTests = true;

  // Mocks page does NOT show Blue
  await studentPage.goto(`${BASE}/mock-exams`, { waitUntil: 'domcontentloaded' });
  await studentPage.waitForTimeout(500);
  report.student.absentInMocks = (await studentPage.getByRole('button', { name: blueName }).count()) === 0;
  if (!report.student.absentInMocks) throw new Error('Blue collection should not appear in mocks');

  // Library tab shows Blue & Red, clicking Blue shows 3 ordered PDFs, pdf1 downloads real bytes, pdf3 is locked
  await studentPage.goto(`${BASE}/learning?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&tab=library`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: blueName }).waitFor({ state: 'visible', timeout: 10000 });
  await studentPage.getByRole('button', { name: redName }).waitFor({ state: 'visible', timeout: 10000 });
  report.student.visibleInLibrary = true;

  await studentPage.getByRole('button', { name: blueName }).click();
  await studentPage.getByRole('heading', { name: pdf1Title }).waitFor({ state: 'visible', timeout: 10000 });
  await studentPage.getByRole('heading', { name: pdf2Title }).waitFor({ state: 'visible', timeout: 10000 });
  await studentPage.getByRole('heading', { name: pdf3Title }).waitFor({ state: 'visible', timeout: 10000 });

  const cardTitles = await studentPage.locator('article h2').allTextContents();
  report.student.orderedCorrectly = cardTitles[0]?.includes(pdf1Title) && cardTitles.length === 3;
  if (!report.student.orderedCorrectly) throw new Error(`Unexpected card order: ${JSON.stringify(cardTitles)}`);

  const pdf1Link = studentPage.locator('article', { hasText: pdf1Title }).locator('a[href]');
  const pdf1Href = await pdf1Link.getAttribute('href');
  if (!pdf1Href) throw new Error('Missing download href on pdf1');
  const dlRes = await studentPage.request.get(pdf1Href.startsWith('http') ? pdf1Href : `${BASE}${pdf1Href}`);
  const dlText = await dlRes.text();
  report.student.pdfDownloadedOk = dlRes.ok() && dlText.includes('%PDF-1.4') && dlText.includes('/Type /Pages') && dlText.includes('%%EOF');
  if (!report.student.pdfDownloadedOk) throw new Error(`PDF download check failed: ${dlRes.status()}`);

  const lockedCardHtml = await studentPage.locator('article', { hasText: pdf3Title }).innerHTML();
  report.student.lockedUrlHidden = !lockedCardHtml.includes('secret.example.com') && lockedCardHtml.includes('فتح عبر الباقة');
  if (!report.student.lockedUrlHidden) throw new Error('Locked PDF exposed secret URL or missing lock CTA');

  const pdf3Row = libList.items.find(i => i.title === pdf3Title);
  const lockedDlRes = await studentPage.request.get(`${BASE}/api/v1/learning-spaces/library/${pdf3Row.id}/download`, { maxRedirects: 0 });
  if (lockedDlRes.status() !== 403) throw new Error(`Expected 403 for locked PDF download by unentitled student, got ${lockedDlRes.status()}`);

  // Verify real question + published assessment + surface isolation (mocks excludes Blue collection)
  const freshCsrf = (await (await adminPage.request.get(`${BASE}/api/v1/auth/csrf`)).json()).csrfToken;
  const qRes = await adminPage.request.post(`${BASE}/api/v1/questions`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: {
      questionCode: `SPEC35-Q-${suffix}`,
      ownerType: 'platform',
      collectionIds: [blueCol.id],
      version: {
        pathId: QUDRAT_PATH_ID,
        subjectId: QUANT_SUBJECT_ID,
        type: 'mcq',
        text: `سؤال مواصفة 35 (${suffix})`,
        correctOptionIndex: 0,
        difficulty: 'medium',
        options: [
          { text: '10' },
          { text: '20' },
          { text: '30' },
          { text: '40' },
        ],
        skillLinks: [{ skillId: '018f0000-0000-7000-c000-000000000001', relationType: 'main' }],
      },
    },
  });
  if (!qRes.ok()) throw new Error(`Create question in blue collection failed: ${qRes.status()} ${await qRes.text()}`);
  const mocksCat = await (await studentPage.request.get(`${BASE}/api/v1/questions/collection-catalog?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&surface=mocks`)).json();
  if ((mocksCat.items || []).some(c => c.id === blueCol.id)) {
    throw new Error('Blue collection with showMocks=false appeared in mocks surface!');
  }

  // Verify explicit bulk remove & restore of PDF 2
  const pdf2Row = libList.items.find(i => i.title === pdf2Title);
  const remMember = await adminPage.request.post(`${BASE}/api/v1/library/collections/${blueCol.id}/members`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: { action: 'remove', itemIds: [pdf2Row.id] },
  });
  if (!remMember.ok()) throw new Error(`Explicit member remove failed: ${remMember.status()}`);
  const addMember = await adminPage.request.post(`${BASE}/api/v1/library/collections/${blueCol.id}/members`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: { action: 'add', itemIds: [pdf2Row.id] },
  });
  if (!addMember.ok()) throw new Error(`Explicit member add failed: ${addMember.status()}`);

  // Admin renames Blue collection & toggles showLibrary=false -> Student sees rename then library-only hide!
  const renamedBlue = `${blueName} - محدث`;
  const renameRes = await adminPage.request.put(`${BASE}/api/v1/questions/collections/${blueCol.id}`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: {
      pathId: QUDRAT_PATH_ID, subjectId: QUANT_SUBJECT_ID, name: renamedBlue, color: 'blue',
      showPractice: true, showSkills: false, showExams: true, showMocks: false, showLibrary: true,
    },
  });
  if (!renameRes.ok()) throw new Error(`Rename failed: ${renameRes.status()}`);
  report.admin.collectionRenamed = true;

  await studentPage.reload({ waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: renamedBlue }).waitFor({ state: 'visible', timeout: 10000 });
  report.student.renamedVisible = true;

  const hideLibRes = await adminPage.request.put(`${BASE}/api/v1/questions/collections/${blueCol.id}`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: {
      pathId: QUDRAT_PATH_ID, subjectId: QUANT_SUBJECT_ID, name: renamedBlue, color: 'blue',
      showPractice: true, showSkills: false, showExams: true, showMocks: false, showLibrary: false,
    },
  });
  if (!hideLibRes.ok()) throw new Error(`Toggle showLibrary=false failed: ${hideLibRes.status()}`);
  report.admin.toggledLibraryOnly = true;

  await studentPage.reload({ waitUntil: 'domcontentloaded' });
  await studentPage.waitForTimeout(500);
  report.student.hiddenAfterLibraryToggle = (await studentPage.getByRole('button', { name: renamedBlue }).count()) === 0;
  await studentPage.goto(`${BASE}/learning?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&tab=questions`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: renamedBlue }).waitFor({ state: 'visible', timeout: 10000 });
  await studentCtx.close();
  await adminCtx.close();

  // 6. Trainer (coach@almeaa.com) real login + scoped role & RBAC verification
  const trainerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const trainerPage = await trainerCtx.newPage();
  attachMonitors(trainerPage, report);

  await loginAs(trainerPage, TRAINER_EMAIL, TRAINER_PASS);
  const meTrainer = await (await trainerPage.request.get(`${BASE}/api/v1/auth/me`)).json();
  report.trainer.hasTeacherRole = Boolean(meTrainer?.user?.roles?.includes('teacher'));
  await trainerPage.goto(`${BASE}/trainer-dashboard`, { waitUntil: 'domcontentloaded' });
  await trainerPage.waitForTimeout(700);
  report.trainer.loggedInUrl = trainerPage.url();
  const scopeRes = await (await trainerPage.request.get(`${BASE}/api/v1/content/trainer-scopes/me`)).json();
  const trainerText = await trainerPage.evaluate(() => document.body.textContent || '');
  report.trainer.hasScopedPath = Boolean(scopeRes?.scope?.pathIds?.includes(QUDRAT_PATH_ID)) && trainerText.includes('القدرات');
  report.trainer.hasScopedSubject = Boolean(scopeRes?.scope?.subjectIds?.includes(QUANT_SUBJECT_ID)) && trainerText.includes('المواد المسندة: 1');
  const tCsrf = (await (await trainerPage.request.get(`${BASE}/api/v1/auth/csrf`)).json()).csrfToken;
  const forbidden = await trainerPage.request.post(`${BASE}/api/v1/questions/collections`, {
    headers: { 'X-CSRF-Token': tCsrf },
    data: { pathId: QUDRAT_PATH_ID, subjectId: QUANT_SUBJECT_ID, name: 'unauth', color: 'red' },
  });
  report.trainer.adminActionBlocked = forbidden.status() === 403;
  await trainerCtx.close();

  console.log(JSON.stringify(report, null, 2));

  const anyOverflow = report.admin.routes.some(r => r.overflow1440 || r.overflow820 || r.overflow390 || !r.hasHeading);
  if (
    report.pageErrors.length > 0 ||
    report.consoleErrors.length > 0 ||
    report.http500s.length > 0 ||
    report.api404s.length > 0 ||
    anyOverflow ||
    !report.trainer.hasTeacherRole ||
    !report.trainer.hasScopedPath ||
    !report.trainer.hasScopedSubject ||
    !report.trainer.adminActionBlocked ||
    !report.student.pdfDownloadedOk ||
    !report.student.hiddenAfterLibraryToggle
  ) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
