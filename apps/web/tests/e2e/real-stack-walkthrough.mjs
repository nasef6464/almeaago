import { chromium } from '@playwright/test';

const BASE = process.env.REAL_STACK_URL || 'http://127.0.0.1:5173';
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
      // Ignore expected 401 before login on /login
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
  admin: { collectionCreated: false, collectionPersisted: false, collectionRenamed: false, routes: [] },
  trainer: { loggedInUrl: '', dashboardLoaded: false, hasScopedPath: false, adminActionBlocked: false },
  student: { loggedInUrl: '', learningLoaded: false },
  pageErrors: [],
  consoleErrors: [],
  http500s: [],
  api404s: [],
};

try {
  // 1. Admin real login + CollectionsManager + all 16 routes across 390 / 820 / 1440 RTL
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const adminPage = await adminCtx.newPage();
  attachMonitors(adminPage, report);

  await loginAs(adminPage, 'admin@almeaa.com', 'Almeaa@2026');
  await adminPage.goto(`${BASE}/admin-dashboard/questions`, { waitUntil: 'networkidle' });

  await adminPage.getByRole('button', { name: 'إدارة البنوك' }).click();
  const prompt = adminPage.getByTestId('collections-scope-prompt');
  await prompt.waitFor({ state: 'visible', timeout: 10000 });
  await prompt.getByLabel('اختر المسار لإدارة البنوك').selectOption({ label: 'مسار القدرات العامة' });
  await prompt.getByLabel('اختر المادة لإدارة البنوك').selectOption({ label: 'الكمي' });

  const bankName = `الأكثر تكرارًا (${Date.now().toString().slice(-4)})`;
  await adminPage.getByLabel('اسم البنك').fill(bankName);
  await adminPage.getByLabel('التدريبات').check();
  await adminPage.getByRole('button', { name: 'حفظ البنك' }).click();
  await adminPage.getByText('تم حفظ البنك وإعدادات ظهوره.').waitFor({ timeout: 10000 });
  report.admin.collectionCreated = true;

  await adminPage.reload({ waitUntil: 'networkidle' });
  await adminPage.getByRole('button', { name: 'إدارة البنوك' }).click();
  const prompt2 = adminPage.getByTestId('collections-scope-prompt');
  await prompt2.waitFor({ state: 'visible', timeout: 10000 });
  await prompt2.getByLabel('اختر المسار لإدارة البنوك').selectOption({ label: 'مسار القدرات العامة' });
  await prompt2.getByLabel('اختر المادة لإدارة البنوك').selectOption({ label: 'الكمي' });
  const opts = await adminPage.getByLabel('إدارة بنوك المادة').locator('option').allTextContents();
  report.admin.collectionPersisted = opts.some(t => t.includes(bankName));
  if (!report.admin.collectionPersisted) throw new Error(`Collection ${bankName} did not persist after reload`);

  // Rename collection and verify ID/persistence
  await adminPage.getByLabel('إدارة بنوك المادة').selectOption({ label: bankName });
  const renamedBank = `${bankName} - محدث`;
  await adminPage.getByLabel('اسم البنك').fill(renamedBank);
  await adminPage.getByRole('button', { name: 'حفظ البنك' }).click();
  await adminPage.getByText('تم حفظ البنك وإعدادات ظهوره.').waitFor({ timeout: 10000 });
  await adminPage.reload({ waitUntil: 'networkidle' });
  await adminPage.getByRole('button', { name: 'إدارة البنوك' }).click();
  const prompt3 = adminPage.getByTestId('collections-scope-prompt');
  await prompt3.getByLabel('اختر المسار لإدارة البنوك').selectOption({ label: 'مسار القدرات العامة' });
  await prompt3.getByLabel('اختر المادة لإدارة البنوك').selectOption({ label: 'الكمي' });
  const optsAfterRename = await adminPage.getByLabel('إدارة بنوك المادة').locator('option').allTextContents();
  report.admin.collectionRenamed = optsAfterRename.some(t => t.includes(renamedBank));
  if (!report.admin.collectionRenamed) throw new Error(`Renamed collection ${renamedBank} did not persist`);

  // Walk all 16 admin routes at 1440 / 820 / 390
  for (const route of ADMIN_ROUTES) {
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await adminPage.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(300);
    const textLen = await adminPage.evaluate(() => document.body.innerText.trim().length);
    const overflow1440 = await adminPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    await adminPage.setViewportSize({ width: 820, height: 1180 });
    await adminPage.waitForTimeout(150);
    const overflow820 = await adminPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.waitForTimeout(150);
    const overflow390 = await adminPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    report.admin.routes.push({ route, textLen, overflow1440, overflow820, overflow390 });
  }
  // 2b. Spec 35: Admin creates shared collection for Library + Practice, creates & approves PDF library item, links to collection
  await adminPage.goto(`${BASE}/admin-dashboard/content?tab=library`, { waitUntil: 'domcontentloaded' });
  await adminPage.waitForTimeout(500);
  await adminPage.getByRole('button', { name: 'إدارة أقسام المكتبة' }).click();
  const libPrompt = adminPage.getByTestId('collections-scope-prompt');
  await libPrompt.waitFor({ state: 'visible', timeout: 10000 });
  await libPrompt.getByLabel('اختر المسار لإدارة البنوك').selectOption({ label: 'مسار القدرات العامة' });
  await libPrompt.getByLabel('اختر المادة لإدارة البنوك').selectOption({ label: 'الكمي' });
  const blueSectionName = `الأقسام الزرقاء (${Date.now().toString().slice(-4)})`;
  await adminPage.getByLabel('اسم البنك').fill(blueSectionName);
  await adminPage.getByRole('checkbox', { name: 'التدريبات' }).check();
  await adminPage.getByRole('checkbox', { name: 'المكتبة' }).check();
  await adminPage.getByRole('button', { name: 'حفظ البنك' }).click();
  await adminPage.getByText('تم حفظ البنك وإعدادات ظهوره.').waitFor({ timeout: 10000 });

  const adminCsrf = await (await adminPage.request.get(`${BASE}/api/v1/auth/csrf`)).json();
  const colListRes = await (await adminPage.request.get(`${BASE}/api/v1/questions/collections?pathId=018f0000-0000-7000-a000-000000000001&subjectId=018f0000-0000-7000-b000-000000000001`)).json();
  const blueCol = colListRes.items.find(c => c.name === blueSectionName);
  if (!blueCol) throw new Error('Shared library collection not found in API');

  const pdfTitle = `الملف الأول (${Date.now().toString().slice(-4)})`;
  const createLibRes = await adminPage.request.post(`${BASE}/api/v1/library`, {
    headers: { 'X-CSRF-Token': adminCsrf.csrfToken },
    data: {
      pathId: '018f0000-0000-7000-a000-000000000001',
      subjectId: '018f0000-0000-7000-b000-000000000001',
      title: pdfTitle,
      description: 'ملف PDF تجريبي ضمن الأقسام الزرقاء',
      type: 'pdf',
      externalUrl: 'https://example.com/sample-geometry.pdf',
      isVisible: true,
      isLocked: false,
      skillIds: ['018f0000-0000-7000-c000-000000000001'],
      collectionIds: [blueCol.id],
      primaryAssetId: '',
    },
  });
  if (!createLibRes.ok()) throw new Error(`Create library item failed: ${createLibRes.status()} ${await createLibRes.text()}`);
  const createdLib = (await createLibRes.json()).item;
  if (!createdLib.collectionIds?.includes(blueCol.id)) throw new Error('collectionIds not persisted on library item');

  const submitRes = await adminPage.request.patch(`${BASE}/api/v1/library/${createdLib.id}/workflow`, {
    headers: { 'X-CSRF-Token': adminCsrf.csrfToken },
    data: { expectedRevision: createdLib.revision, status: 'pending_review', reviewerNotes: '' },
  });
  if (!submitRes.ok()) throw new Error(`Submit library failed: ${submitRes.status()}`);
  const submittedLib = (await submitRes.json()).item;

  const approveRes = await adminPage.request.patch(`${BASE}/api/v1/library/${createdLib.id}/workflow`, {
    headers: { 'X-CSRF-Token': adminCsrf.csrfToken },
    data: { expectedRevision: submittedLib.revision, status: 'approved', reviewerNotes: 'approved for local e2e' },
  });
  if (!approveRes.ok()) throw new Error(`Approve library failed: ${approveRes.status()}`);

  report.admin.sharedLibraryLinked = true;
  await adminCtx.close();

  // 2. Trainer (coach@almeaa.com) real login + scope + negative RBAC check
  const trainerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const trainerPage = await trainerCtx.newPage();
  attachMonitors(trainerPage, report);

  await loginAs(trainerPage, 'coach@almeaa.com', 'Almeaa@2026');
  await trainerPage.goto(`${BASE}/trainer-dashboard`, { waitUntil: 'domcontentloaded' });
  await trainerPage.waitForTimeout(900);
  report.trainer.loggedInUrl = trainerPage.url();
  const trainerBody = await trainerPage.evaluate(() => document.body.innerText);
  report.trainer.dashboardLoaded = trainerBody.trim().length > 100;
  report.trainer.hasScopedPath = trainerBody.includes('القدرات') || trainerBody.includes('الكمي');
  // Negative RBAC check: trainer must receive 403 when attempting admin collection write
  const csrfRes = await trainerPage.request.get(`${BASE}/api/v1/auth/csrf`);
  const csrfJson = await csrfRes.json().catch(() => ({}));
  const forbiddenRes = await trainerPage.request.post(`${BASE}/api/v1/questions/collections`, {
    headers: { 'X-CSRF-Token': csrfJson.csrfToken || '' },
    data: { pathId: '018f0000-0000-7000-a000-000000000001', subjectId: '018f0000-0000-7000-b000-000000000001', name: 'unauthorized', color: 'red' },
  });
  report.trainer.adminActionBlocked = forbiddenRes.status() === 403;
  await trainerCtx.close();

  // 3. Student (student@almeaa.com) real login + learning space
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const studentPage = await studentCtx.newPage();
  attachMonitors(studentPage, report);

  await loginAs(studentPage, 'student@almeaa.com', 'Almeaa@2026');
  await studentPage.goto(`${BASE}/learning?pathId=018f0000-0000-7000-a000-000000000001&subjectId=018f0000-0000-7000-b000-000000000001&tab=library`, { waitUntil: 'domcontentloaded' });
  await studentPage.waitForTimeout(900);
  report.student.loggedInUrl = studentPage.url();
  report.student.learningLoaded = (await studentPage.evaluate(() => document.body.innerText.trim().length)) > 50;
  const bluePill = studentPage.getByRole('button', { name: blueSectionName });
  await bluePill.waitFor({ state: 'visible', timeout: 10000 });
  await bluePill.click();
  await studentPage.getByText(pdfTitle).waitFor({ state: 'visible', timeout: 10000 });
  report.student.sharedLibraryVisible = true;
  await studentCtx.close();

  console.log(JSON.stringify(report, null, 2));

  const anyOverflow = report.admin.routes.some(r => r.overflow1440 || r.overflow820 || r.overflow390);
  if (report.pageErrors.length > 0 || report.http500s.length > 0 || report.api404s.length > 0 || anyOverflow || !report.trainer.adminActionBlocked) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
