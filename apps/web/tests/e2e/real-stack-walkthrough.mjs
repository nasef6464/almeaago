import { chromium } from '@playwright/test';

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('BLOCKED: Set E2E_ISOLATED_STACK=1 after verifying isolated local stack before running real-stack-walkthrough');
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
function assertLoopbackUrl(name, raw) {
  if (!raw) throw new Error(`BLOCKED: ${name} is required`);
  const parsed = new URL(raw);
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`BLOCKED: ${name} must target loopback only, got ${parsed.hostname}`);
  }
  return parsed;
}

const BASE = process.env.REAL_STACK_URL || '';
assertLoopbackUrl('REAL_STACK_URL', BASE);
assertLoopbackUrl('REAL_STACK_API_URL', process.env.REAL_STACK_API_URL || '');
const parsedDb = assertLoopbackUrl('REAL_STACK_DB_URL', process.env.REAL_STACK_DB_URL || '');
const dbName = parsedDb.pathname.replace(/^\//, '').toLowerCase();
if (!dbName || dbName.includes('neon') || dbName.includes('prod')) {
  throw new Error(`BLOCKED: REAL_STACK_DB_URL must point to a disposable local DB, got "${dbName}"`);
}

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`BLOCKED: ${name} env var is required (no default credentials allowed)`);
  return v;
}

const ADMIN_EMAIL = requireEnv('E2E_ADMIN_EMAIL');
const ADMIN_PASS = requireEnv('E2E_ADMIN_PASSWORD');
const TRAINER_EMAIL = requireEnv('E2E_TRAINER_EMAIL');
const TRAINER_PASS = requireEnv('E2E_TRAINER_PASSWORD');
const STUDENT_EMAIL = requireEnv('E2E_STUDENT_EMAIL');
const STUDENT_PASS = requireEnv('E2E_STUDENT_PASSWORD');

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
  await adminPage.getByLabel('إدارة بنوك المادة').locator('option', { hasText: blueName }).waitFor({ state: 'attached', timeout: 10000 });
  const opts = await adminPage.getByLabel('إدارة بنوك المادة').locator('option').allTextContents();
  report.admin.collectionPersisted = opts.some(t => t.includes(blueName)) && opts.some(t => t.includes(redName));
  if (!report.admin.collectionPersisted) throw new Error('Collections did not persist after reload');

  // 2. Upload real PDF via LibraryEditorPanel UI, link to Blue + Red, save & approve 3 PDFs
  await adminPage.goto(`${BASE}/admin-dashboard/content?tab=library`, { waitUntil: 'domcontentloaded' });
  await adminPage.waitForTimeout(500);

  const pdf1Title = `الملف الأول (${suffix})`;
  const pdf2Title = `الملف الثاني (${suffix})`;
  const pdf3Title = `الملف الثالث المقفل (${suffix})`;

  // Create ALL 3 PDFs via actual LibraryEditorPanel UI + real file upload!
  const uploadLibraryPdfViaUi = async ({ title, cols, locked }) => {
    await adminPage.getByRole('button', { name: 'إضافة للمكتبة' }).click();
    await adminPage.getByLabel('العنوان *').fill(title);
    await adminPage.getByLabel('المسار *').selectOption(QUDRAT_PATH_ID);
    await adminPage.getByLabel('المادة *').selectOption(QUANT_SUBJECT_ID);
    const pdfBuffer = buildValidPdfBuffer(`Spec 35 ${title}`);
    await adminPage.getByLabel('رفع ملف PDF').setInputFiles({
      name: `spec35-${Date.now()}.pdf`,
      mimeType: 'application/pdf',
      buffer: pdfBuffer,
    });
    await adminPage.getByText(/تم رفع الملف بنجاح/).waitFor({ timeout: 15000 });
    await adminPage.getByRole('checkbox', { name: 'الأعداد والعمليات' }).check();
    for (const colName of cols) {
      await adminPage.getByRole('checkbox', { name: colName }).check();
    }
    await adminPage.getByRole('checkbox', { name: 'ظاهر على المنصة' }).check();
    if (locked) {
      await adminPage.getByRole('checkbox', { name: 'مغلق حسب الوصول' }).check();
    }
    await adminPage.getByRole('button', { name: 'حفظ' }).click();
    await adminPage.getByText('إدارة أقسام المكتبة').waitFor({ timeout: 15000 });
  };

  await uploadLibraryPdfViaUi({ title: pdf1Title, cols: [blueName, redName], locked: false });
  await uploadLibraryPdfViaUi({ title: pdf2Title, cols: [blueName], locked: false });
  await uploadLibraryPdfViaUi({ title: pdf3Title, cols: [blueName], locked: true });
  report.admin.pdfUploadedInEditor = true;

  const adminCsrf = (await (await adminPage.request.get(`${BASE}/api/v1/auth/csrf`)).json()).csrfToken;
  const colsRes = await (await adminPage.request.get(`${BASE}/api/v1/questions/collections?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}`)).json();
  const blueCol = colsRes.items.find(c => c.name === blueName);
  const redCol = colsRes.items.find(c => c.name === redName);
  if (!blueCol || !redCol) throw new Error('Blue or Red collection missing');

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

  const verifyPdfDownload = async (title) => {
    const link = studentPage.locator('article', { hasText: title }).locator('a[href]');
    const href = await link.getAttribute('href');
    if (!href) throw new Error(`Missing download href on ${title}`);
    const dlRes = await studentPage.request.get(href.startsWith('http') ? href : `${BASE}${href}`);
    const dlText = await dlRes.text();
    const ok = dlRes.ok() && dlText.includes('%PDF-1.4') && dlText.includes('/Type /Pages') && dlText.includes('%%EOF');
    if (!ok) throw new Error(`PDF download check failed for ${title}: ${dlRes.status()}`);
  };
  await verifyPdfDownload(pdf1Title);
  await verifyPdfDownload(pdf2Title);
  report.student.pdfDownloadedOk = true;

  const lockedCardHtml = await studentPage.locator('article', { hasText: pdf3Title }).innerHTML();
  report.student.lockedUrlHidden = !lockedCardHtml.includes('secret.example.com') && lockedCardHtml.includes('فتح عبر الباقة');
  if (!report.student.lockedUrlHidden) throw new Error('Locked PDF exposed secret URL or missing lock CTA');

  const pdf3Row = libList.items.find(i => i.title === pdf3Title);
  const lockedDlRes = await studentPage.request.get(`${BASE}/api/v1/learning-spaces/library/${pdf3Row.id}/download`, { maxRedirects: 0 });
  if (lockedDlRes.status() !== 403) throw new Error(`Expected 403 for locked PDF download by unentitled student, got ${lockedDlRes.status()}`);

  // Verify 2 approved eligible questions + published Assessment + student placement consumption
  const freshCsrf = (await (await adminPage.request.get(`${BASE}/api/v1/auth/csrf`)).json()).csrfToken;
  const approvedQuestionIds = [];
  for (let qi = 1; qi <= 2; qi++) {
    const qRes = await adminPage.request.post(`${BASE}/api/v1/questions`, {
      headers: { 'X-CSRF-Token': freshCsrf },
      data: {
        questionCode: `SPEC35-Q${qi}-${suffix}`,
        ownerType: 'platform',
        collectionIds: [blueCol.id],
        version: {
          pathId: QUDRAT_PATH_ID,
          subjectId: QUANT_SUBJECT_ID,
          type: 'mcq',
          text: `سؤال مواصفة 35 رقم ${qi} (${suffix})`,
          correctOptionIndex: 0,
          difficulty: 'medium',
          options: [{ text: '10' }, { text: '20' }, { text: '30' }, { text: '40' }],
          skillLinks: [{ skillId: '018f0000-0000-7000-c000-000000000001', relationType: 'main' }],
        },
      },
    });
    if (!qRes.ok()) throw new Error(`Create question ${qi} in blue collection failed: ${qRes.status()} ${await qRes.text()}`);
    const qObj = (await qRes.json()).question;
    const subQ = await adminPage.request.patch(`${BASE}/api/v1/questions/${qObj.id}/workflow`, {
      headers: { 'X-CSRF-Token': freshCsrf },
      data: { expectedCurrentVersion: qObj.currentVersion || 1, status: 'pending_review', reviewerNotes: '' },
    });
    if (!subQ.ok()) throw new Error(`Submit question ${qi} failed: ${subQ.status()} ${await subQ.text()}`);
    const appQ = await adminPage.request.patch(`${BASE}/api/v1/questions/${qObj.id}/workflow`, {
      headers: { 'X-CSRF-Token': freshCsrf },
      data: { expectedCurrentVersion: qObj.currentVersion || 1, status: 'approved', reviewerNotes: 'spec35' },
    });
    if (!appQ.ok()) throw new Error(`Approve question ${qi} failed: ${appQ.status()} ${await appQ.text()}`);
    approvedQuestionIds.push(qObj.id);
  }
  const mocksCat = await (await studentPage.request.get(`${BASE}/api/v1/questions/collection-catalog?pathId=${QUDRAT_PATH_ID}&subjectId=${QUANT_SUBJECT_ID}&surface=mocks`)).json();
  if ((mocksCat.items || []).some(c => c.id === blueCol.id)) {
    throw new Error('Blue collection with showMocks=false appeared in mocks surface!');
  }
  // Create, approve & publish an Assessment + place it on 'tests' slot
  const secId = crypto.randomUUID();
  const assRes = await adminPage.request.post(`${BASE}/api/v1/assessments`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: {
      code: `SPEC35-EXAM-${suffix}`,
      ownerType: 'platform',
      isVisible: true,
      version: {
        accessType: 'free',
        pathId: QUDRAT_PATH_ID,
        subjectId: QUANT_SUBJECT_ID,
        title: `اختبار مواصفة 35 (${suffix})`,
        description: 'اختبار التحقق من القسم الأزرق',
        kind: 'normal',
        normalMode: 'exam',
        passingScore: 50,
        maxAttempts: 5,
        showExplanations: true,
        showAnswers: true,
        showResultsReport: true,
        allowQuestionReview: true,
        optionLayout: 'auto',
        presentation: {},
      },
      sections: [{ id: secId, title: 'القسم الأول', subjectId: QUANT_SUBJECT_ID, domain: 'general', sortOrder: 1 }],
      questions: approvedQuestionIds.map((qid, idx) => ({ questionId: qid, questionVersion: 1, sectionId: secId, sortOrder: idx + 1, points: 1 })),
    },
  });
  if (!assRes.ok()) throw new Error(`Create assessment failed: ${assRes.status()} ${await assRes.text()}`);
  const assObj = (await assRes.json()).assessment;
  const rev1 = assObj.revision || 1;
  const w1 = await adminPage.request.post(`${BASE}/api/v1/assessments/${assObj.id}/workflow`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: { expectedRevision: rev1, status: 'pending_review', reviewerNotes: '' },
  });
  if (!w1.ok()) throw new Error(`Submit assessment workflow failed: ${w1.status()} ${await w1.text()}`);
  const rev2 = (await w1.json()).assessment?.revision || rev1 + 1;
  const w2 = await adminPage.request.post(`${BASE}/api/v1/assessments/${assObj.id}/workflow`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: { expectedRevision: rev2, status: 'approved', reviewerNotes: 'spec35' },
  });
  if (!w2.ok()) throw new Error(`Approve assessment workflow failed: ${w2.status()} ${await w2.text()}`);
  const rev3 = (await w2.json()).assessment?.revision || rev2 + 1;
  const pubRes = await adminPage.request.post(`${BASE}/api/v1/assessments/${assObj.id}/publication`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: { expectedRevision: rev3, published: true },
  });
  if (!pubRes.ok()) throw new Error(`Publish assessment failed: ${pubRes.status()} ${await pubRes.text()}`);
  const placeRes = await adminPage.request.post(`${BASE}/api/v1/assessments/${assObj.id}/placements`, {
    headers: { 'X-CSRF-Token': freshCsrf },
    data: { pathId: QUDRAT_PATH_ID, subjectId: QUANT_SUBJECT_ID, slot: 'tests', accessType: 'free', sortOrder: 1, isVisible: true },
  });
  if (!placeRes.ok()) throw new Error(`Create placement failed: ${placeRes.status()} ${await placeRes.text()}`);
  const placementObj = (await placeRes.json()).placement;
  const studentCsrf = (await (await studentPage.request.get(`${BASE}/api/v1/auth/csrf`)).json()).csrfToken;
  const startAss = await studentPage.request.post(`${BASE}/api/v1/assessments/${assObj.id}/attempts`, {
    headers: { 'X-CSRF-Token': studentCsrf },
    data: { startKey: `spec35-ass-${suffix}` },
  });
  if (!startAss.ok()) throw new Error(`Start published assessment failed: ${startAss.status()} ${await startAss.text()}`);
  const selfQuiz = await studentPage.request.post(`${BASE}/api/v1/assessment-attempts/self`, {
    headers: { 'X-CSRF-Token': studentCsrf },
    data: {
      pathId: QUDRAT_PATH_ID,
      subjectId: QUANT_SUBJECT_ID,
      collectionId: blueCol.id,
      collectionSurface: 'training',
      skillIds: ['018f0000-0000-7000-c000-000000000001'],
      questionType: 'all',
      evidenceType: 'assessment',
      questionCount: 2,
      timeLimitMinutes: 10,
      startKey: `spec35-self-${suffix}`,
    },
  });
  if (!selfQuiz.ok()) throw new Error(`Start Blue collection self-quiz failed: ${selfQuiz.status()} ${await selfQuiz.text()}`);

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
