import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { validateMediaStack, startOwnedRedis } from './courses-media-local-stack.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(WEB_DIR, '../..');

const { redisPort: REDIS_PORT } = validateMediaStack({
  ...process.env,
  E2E_API_URL: process.env.E2E_API_URL || 'http://127.0.0.1:18092',
  E2E_WEB_URL: process.env.E2E_WEB_URL || 'http://127.0.0.1:14185',
  E2E_REDIS_PORT: process.env.E2E_REDIS_PORT || '16382',
  E2E_R2_PORT: process.env.E2E_R2_PORT || '19092',
});

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18092';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14185';
const DB_URL = process.env.E2E_DATABASE_URL;
const API_BIN = process.env.E2E_API_BIN;
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

async function waitForOk(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const apiParsed = new URL(API_URL);
const webParsed = new URL(WEB_URL);

function scrubbedApiEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(R2_|CLOUDINARY_|S3_|AWS_|VERCEL_|OPENAI_|GEMINI_|ANTHROPIC_|STRIPE_|TAP_)/i.test(k)) {
      delete env[k];
    }
  }
  return {
    ...env,
    DATABASE_URL: DB_URL,
    REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
    CLASSROOM_PIN_SECRET: 'course-pricing-local-pin-secret-32c',
    HTTP_ADDR: apiParsed.host,
    WEB_ORIGIN: WEB_URL,
    AUTH_COOKIE_SECURE: 'false',
  };
}

let redis, apiProc, viteProc, browser;
try {
  redis = await startOwnedRedis(process.env.E2E_REDIS_BIN, REDIS_PORT);
  apiProc = spawn(API_BIN, [], {
    cwd: REPO_ROOT,
    env: scrubbedApiEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
  apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));

  viteProc = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
    { cwd: WEB_DIR, env: { ...process.env, E2E_API_TARGET: API_URL }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  viteProc.stdout.on('data', (d) => process.stdout.write(`[VITE] ${d}`));
  viteProc.stderr.on('data', (d) => process.stderr.write(`[VITE] ${d}`));

  await waitForOk(`${API_URL}/health/ready`, 40000);
  await waitForOk(`${WEB_URL}/`, 40000);

  browser = await chromium.launch({ headless: true });

  async function freshCsrf(page) {
    const res = await page.request.get(`${WEB_URL}/api/v1/auth/csrf`);
    return (await res.json()).csrfToken;
  }

  async function registerAndLoginUI(page, name, email, roleToGrant) {
    await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
    const reg = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
      headers: { 'X-CSRF-Token': await freshCsrf(page) },
      data: { name, email, password: 'Password123!' },
    });
    if (!reg.ok()) throw new Error(`Register ${email} failed: ${reg.status()} ${await reg.text()}`);
    const body = await reg.json();
    if (roleToGrant) {
      execFileSync(PSQL_BIN, [
        DB_URL, '-c',
        `INSERT INTO user_roles(user_id, role) SELECT id, '${roleToGrant}' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING;`,
      ], { stdio: 'inherit' });
    }
    const form = page.locator('#smart-login-form');
    await form.waitFor({ state: 'visible', timeout: 15000 });
    await form.locator('input').nth(0).fill(email);
    await form.locator('input[type="password"]').fill('Password123!');
    await form.locator('button[type="submit"]').click();
    await page.waitForTimeout(1000);
    return body.user.id;
  }

  async function apiPost(page, p, data) {
    const res = await page.request.post(`${WEB_URL}${p}`, {
      headers: { 'X-CSRF-Token': await freshCsrf(page) },
      data,
    });
    if (!res.ok()) throw new Error(`POST ${p} -> ${res.status()}: ${await res.text()}`);
    return res.json();
  }

  async function apiPatch(page, p, data) {
    const res = await page.request.patch(`${WEB_URL}${p}`, {
      headers: { 'X-CSRF-Token': await freshCsrf(page) },
      data,
    });
    if (!res.ok()) throw new Error(`PATCH ${p} -> ${res.status()}: ${await res.text()}`);
    return res.json();
  }

  const runId = Date.now();
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  await registerAndLoginUI(adminPage, 'Pricing Admin', `pricing-admin-${runId}@almeaa.test`, 'admin');

  // Seed taxonomy + skill + approved lesson + draft priced course
  const pathId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/paths', { code: `PRC-P-${runId}`, name: `مسار التسعير ${runId}` })).path.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/paths/${pathId}`, { status: 'active' });
  const subjectId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/subjects', { pathId, code: `PRC-S-${runId}`, name: `مادة التسعير ${runId}` })).subject.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/subjects/${subjectId}`, { status: 'active' });
  const skillId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/skills', { subjectId, code: `PRC-SK-${runId}`, name: `مهارة التسعير ${runId}`, kind: 'main' })).skill.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/skills/${skillId}`, { status: 'active' });

  const lesson = (await apiPost(adminPage, '/api/v1/lessons', {
    pathId, subjectId, title: `درس التسعير ${runId}`, description: 'محتوى مدفوع',
    type: 'text', contentText: 'نص الدرس المدفوع', durationSeconds: 180,
    ownerType: 'platform', isVisible: true, isLocked: false, skillIds: [skillId], assetIds: [],
  })).lesson;
  const lRev = (await apiPatch(adminPage, `/api/v1/lessons/${lesson.id}/workflow`, { status: 'pending_review', expectedRevision: lesson.revision, reviewerNotes: 'للمراجعة' })).lesson.revision;
  await apiPatch(adminPage, `/api/v1/lessons/${lesson.id}/workflow`, { status: 'approved', expectedRevision: lRev, reviewerNotes: 'معتمد' });

  const course = (await apiPost(adminPage, '/api/v1/courses', {
    pathId, subjectId, title: `دورة التسعير ${runId}`, description: 'وصف الدورة',
    instructorName: 'فريق المئة', durationMinutes: 45, level: 'beginner',
    ownerType: 'platform', isVisible: true, dripContentEnabled: false, certificateEnabled: true,
    presentation: { price: 50, currency: 'ر.س' }, skillIds: [skillId],
  })).course;
  const courseId = course.id;

  // Admin UI: open CourseEditorPanel, add module + lesson, verify approval blocked without Commerce offer
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content?tab=courses`, { waitUntil: 'domcontentloaded' });
  await adminPage.locator('tr', { hasText: `دورة التسعير ${runId}` }).getByRole('button', { name: /تعديل/ }).click();
  await adminPage.getByRole('heading', { name: 'تعديل الدورة (Master Builder)' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByRole('button', { name: 'إضافة قسم' }).click();
  await adminPage.getByText('لا توجد دروس في هذا القسم.').waitFor({ state: 'visible', timeout: 10000 });
  const lessonSelect = adminPage.locator('select').filter({ hasText: 'استدعاء درس مرئي / نصي موجود...' }).first();
  await lessonSelect.selectOption(lesson.id);
  await adminPage.getByRole('button', { name: 'ربط الدرس' }).first().click();
  await adminPage.getByText(`درس التسعير ${runId}`).first().waitFor({ state: 'visible', timeout: 10000 });

  const beforeSubmit = await (await adminPage.request.get(`${WEB_URL}/api/v1/courses/${courseId}`)).json();
  const submitted = await apiPatch(adminPage, `/api/v1/courses/${courseId}/workflow`, {
    status: 'pending_review', expectedRevision: beforeSubmit.course.revision, reviewerNotes: 'review',
  });
  const blockedApprove = await adminPage.request.patch(`${WEB_URL}/api/v1/courses/${courseId}/workflow`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { status: 'approved', expectedRevision: submitted.course.revision, reviewerNotes: 'should fail' },
  });
  if (blockedApprove.status() !== 409) {
    throw new Error(`Expected 409 approval block without Commerce offer, got ${blockedApprove.status()}`);
  }

  // Reload CourseEditorPanel so it holds the post-submit revision, then save 50 SAR in Pricing tab
  await adminPage.reload({ waitUntil: 'domcontentloaded' });
  await adminPage.locator('tr', { hasText: `دورة التسعير ${runId}` }).getByRole('button', { name: /تعديل/ }).click();
  await adminPage.getByRole('heading', { name: 'تعديل الدورة (Master Builder)' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByRole('button', { name: /التسعير|الأسعار/ }).first().click();
  await adminPage.getByTestId('course-commerce-offer-warning').waitFor({ state: 'visible', timeout: 10000 });
  const offerMode = adminPage.getByTestId('course-offer-mode');
  const priceInput = adminPage.getByTestId('course-offer-price');
  const readCourse = async () => {
    const response = await adminPage.request.get(`${WEB_URL}/api/v1/courses/${courseId}`);
    if (!response.ok()) throw new Error('Unable to read persisted course');
    return (await response.json()).course;
  };
  const beforeOfferEdit = await readCourse();
  if (await offerMode.inputValue() !== '') throw new Error('Unconfigured course must not preselect free or paid');
  await adminPage.getByRole('button', { name: 'حفظ الأسعار', exact: true }).click();
  await adminPage.getByText('حدد نوع العرض صراحة، وأدخل سعرًا صالحًا للدورة المدفوعة.', {exact:true}).waitFor();
  let blank = await readCourse();
  if (blank.commerceOffer || blank.revision !== beforeOfferEdit.revision) throw new Error('Blank offer save persisted state');
  await offerMode.selectOption('paid');
  await priceInput.fill('');
  await adminPage.getByRole('button', { name: 'حفظ الأسعار', exact: true }).click();
  blank = await readCourse();
  if (blank.commerceOffer || blank.revision !== beforeOfferEdit.revision) throw new Error('Blank paid price persisted state');
  await priceInput.fill('50');
  await adminPage.getByRole('button', { name: 'حفظ الأسعار' }).click();
  await adminPage.getByTestId('course-commerce-offer-status').waitFor({ state: 'visible', timeout: 15000 });
  const offerStatusText = await adminPage.getByTestId('course-commerce-offer-status').innerText();
  if (!offerStatusText.includes('50 SAR')) {
    throw new Error(`Expected canonical 50 SAR offer status, got: ${offerStatusText}`);
  }

  const afterOfferEdit = await readCourse();
  if (afterOfferEdit.revision !== beforeOfferEdit.revision || JSON.stringify(afterOfferEdit.presentation) !== JSON.stringify(beforeOfferEdit.presentation)) throw new Error('Offer save modified course presentation or revision');

  // Reload and approve + publish
  await adminPage.reload({ waitUntil: 'domcontentloaded' });
  const readyCourse = await (await adminPage.request.get(`${WEB_URL}/api/v1/courses/${courseId}`)).json();
  if (!readyCourse.course.commerceOffer || readyCourse.course.commerceOffer.priceMinor !== 5000 || readyCourse.course.commerceOffer.revision !== 1) {
    throw new Error(`Expected persisted commerceOffer 5000 minor rev=1 after reload, got ${JSON.stringify(readyCourse.course.commerceOffer)}`);
  }
  const approved = await apiPatch(adminPage, `/api/v1/courses/${courseId}/workflow`, {
    status: 'approved', expectedRevision: readyCourse.course.revision, reviewerNotes: 'ready',
  });
  await apiPatch(adminPage, `/api/v1/courses/${courseId}/publication`, {
    expectedRevision: approved.course.revision, isPublished: true,
  });

  // Buyer views course across 1440, 820, 390 RTL
  const buyerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const buyerPage = await buyerCtx.newPage();
  await registerAndLoginUI(buyerPage, 'Buyer Student', `buyer-${runId}@almeaa.test`, 'student');

  // Denied-role test: student cannot call PUT /api/v1/commerce/admin/courses/{id}/offer
  const deniedPut = await buyerPage.request.put(`${WEB_URL}/api/v1/commerce/admin/courses/${courseId}/offer`, {
    headers: { 'X-CSRF-Token': await freshCsrf(buyerPage) },
    data: { accessMode: 'free', priceMinor: 0, currency: 'SAR', status: 'active', isVisible: true, expectedOfferRevision: 1 },
  });
  if (deniedPut.status() !== 403) {
    throw new Error(`Expected 403 for student calling upsertCourseOffer, got ${deniedPut.status()}`);
  }

  // Missing-offer regression: course without commerce_products row cannot be enrolled free
  const unconfiguredCourse = (await apiPost(adminPage, '/api/v1/courses', {
    pathId, subjectId, title: `دورة غير مهيأة ${runId}`, description: 'بدون عرض',
    instructorName: 'فريق المئة', durationMinutes: 20, level: 'beginner',
    ownerType: 'platform', isVisible: true, dripContentEnabled: false, certificateEnabled: false,
    presentation: {}, skillIds: [skillId],
  })).course;
  const uncEnroll = await buyerPage.request.post(`${WEB_URL}/api/v1/courses/${unconfiguredCourse.id}/enroll`, {
    headers: { 'X-CSRF-Token': await freshCsrf(buyerPage) },
    data: {},
  });
  if (uncEnroll.ok()) {
    throw new Error(`Expected missing-offer course enroll to be refused, got ${uncEnroll.status()}`);
  }

  // Reconstruct courses published before the explicit-offer approval gate existed.
  // Only newly created synthetic rows in the validated local disposable DB are changed.
  for (const legacyPrice of [undefined, 175]) {
    const legacy = (await apiPost(adminPage, '/api/v1/courses', {
      pathId, subjectId, title: `دورة منشورة قديمة ${legacyPrice ?? 'بلا سعر'} ${runId}`,
      description: 'اختبار دورة سابقة دون عرض تجاري', instructorName: 'فريق المئة',
      durationMinutes: 20, level: 'beginner', ownerType: 'platform', isVisible: true,
      presentation: legacyPrice === undefined ? {} : { price: legacyPrice }, skillIds: [skillId],
    })).course;
    const module = await apiPost(adminPage, `/api/v1/courses/${legacy.id}/modules`, {
      expectedRevision: legacy.revision, title: 'القسم القديم', sortOrder: 1, status: 'active',
    });
    const put = await adminPage.request.put(
      `${WEB_URL}/api/v1/courses/${legacy.id}/modules/${module.module.id}/lessons/${lesson.id}`,
      {
        headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
        data: { expectedRevision: module.courseRevision, sortOrder: 1, isPreview: false },
      },
    );
    if (!put.ok()) throw new Error(`Synthetic legacy lesson placement failed: ${put.status()}`);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(legacy.id)) throw new Error('Invalid legacy fixture UUID');
    const published = execFileSync(PSQL_BIN, [
      DB_URL, '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c',
      `UPDATE courses SET workflow_status='approved', is_published=true, approved_at=now(), published_at=now()
       WHERE id='${legacy.id}'::uuid AND workflow_status='draft' AND NOT is_published
       AND NOT EXISTS (SELECT 1 FROM commerce_products WHERE course_id=courses.id) RETURNING id;`,
    ], { encoding: 'utf8' }).trim();
    if (published !== legacy.id) throw new Error('Synthetic legacy publication fixture was not established');

    const guest = await browser.newContext();
    try {
      const page = await guest.newPage();
      await page.goto(`${WEB_URL}/courses`, { waitUntil: 'domcontentloaded' });
      const link = page.locator(`a[href="/course/${legacy.id}"]`);
      await link.waitFor({ state: 'visible', timeout: 15000 });
      await link.click();
      await page.getByTestId('course-access-label').waitFor({ state: 'visible', timeout: 15000 });
      if (await page.getByTestId('course-price-label').innerText() !== 'غير متاح') {
        throw new Error('Legacy course without offer showed a purchasable/free price');
      }
      const locked = page.getByRole('button', { name: new RegExp(`درس التسعير ${runId}`) });
      await locked.waitFor({ state: 'visible', timeout: 10000 });
      if (!await locked.isDisabled() || await page.getByRole('button', { name: 'شراء الدورة الآن' }).count()) {
        throw new Error('Legacy course without offer presented a purchase action');
      }
    } finally {
      await guest.close();
    }

    await buyerPage.goto(`${WEB_URL}/checkout?courseId=${legacy.id}`, { waitUntil: 'domcontentloaded' });
    await buyerPage.getByText('لم يتم العثور على منتج تجاري مسجل لهذه الدورة أو المحتوى.').waitFor({ state: 'visible', timeout: 15000 });
    if (await buyerPage.getByRole('button', { name: 'تأكيد إرسال طلب التحويل البنكي' }).count()) {
      throw new Error('Legacy course without offer produced a payment form');
    }
  }
  console.log('PUBLISHED_LEGACY_COURSE_OFFER_PASS');

  for (const vp of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
    await buyerPage.setViewportSize(vp);
    await buyerPage.goto(`${WEB_URL}/course/${courseId}`, { waitUntil: 'domcontentloaded' });
    await buyerPage.getByTestId('course-price-label').waitFor({ state: 'visible', timeout: 15000 });
    const priceText = await buyerPage.getByTestId('course-price-label').innerText();
    if (!priceText.includes('50')) {
      throw new Error(`Viewport ${vp.width}: expected 50 in course-price-label, got "${priceText}"`);
    }
    const overflow = await buyerPage.evaluate(() => ({
      dir: document.documentElement.dir || getComputedStyle(document.documentElement).direction,
      over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));
    if (overflow.dir !== 'rtl' || overflow.over) {
      throw new Error(`Viewport ${vp.width} RTL/overflow check failed: ${JSON.stringify(overflow)}`);
    }
  }

  // Buyer clicks purchase -> /checkout?courseId=... -> submits transfer checkout via ACTUAL UI
  await buyerPage.setViewportSize({ width: 1440, height: 900 });
  await buyerPage.locator('button:has-text("اشترك الآن"), button:has-text("شراء")').first().click();
  await buyerPage.waitForURL(`**/checkout?courseId=${courseId}`, { timeout: 15000 });
  await buyerPage.getByLabel('وسيلة الدفع').selectOption('transfer');
  await buyerPage.getByPlaceholder('اسم صاحب الحساب المحول منه (اختياري)').fill('Buyer Student');
  await buyerPage.getByLabel('بنك المحوّل').selectOption('مصرف الراجحي');
  await buyerPage.getByPlaceholder('رقم مرجع التحويل أو آخر 4 أرقام من الحساب (اختياري)').fill(`REF-${runId}`);
  await buyerPage.getByPlaceholder('https://...').fill('https://example.com/receipt.png');
  await buyerPage.getByRole('button', { name: 'تأكيد إرسال طلب التحويل البنكي' }).click();
  await buyerPage.getByTestId('payment-request-status').waitFor({ state: 'visible', timeout: 15000 });
  await buyerPage.reload({ waitUntil: 'domcontentloaded' });
  await buyerPage.getByTestId('payment-request-status').waitFor({ state: 'visible', timeout: 15000 });

  // Admin opens /admin-dashboard/commerce and approves payment request via ACTUAL UI
  adminPage.on('dialog', async (dialog) => {
    await dialog.accept(`E2E-REF-${runId}`);
  });
  await adminPage.goto(`${WEB_URL}/admin-dashboard/commerce`, { waitUntil: 'domcontentloaded' });
  const pendingCard = adminPage.locator('section', { hasText: 'طلبات الدفع المعلقة' }).locator('article', { hasText: `دورة التسعير ${runId}` }).first();
  await pendingCard.waitFor({ state: 'visible', timeout: 15000 });
  await pendingCard.getByRole('button', { name: 'اعتماد' }).click();
  await adminPage.getByText('تم اعتماد الطلب وإنشاء صلاحية الوصول من الخادم.').waitFor({ state: 'visible', timeout: 15000 });

  // Buyer now has access to course & paid lesson
  const buyerCourseApi = await (await buyerPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${courseId}`)).json();
  if (!buyerCourseApi.course.access?.allowed) {
    throw new Error(`Expected buyer access allowed after UI approval, got ${JSON.stringify(buyerCourseApi.course.access)}`);
  }
  const paidLessonRes = await buyerPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${courseId}/lessons/${lesson.id}`);
  if (!paidLessonRes.ok()) {
    throw new Error(`Expected buyer 200 on paid lesson, got ${paidLessonRes.status()}`);
  }

  // Concurrent stale revision (rev=0) rejected with 409, then valid rev=1 updates to 75 SAR
  const stalePut = await adminPage.request.put(`${WEB_URL}/api/v1/commerce/admin/courses/${courseId}/offer`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { accessMode: 'paid', priceMinor: 9000, currency: 'SAR', status: 'active', isVisible: true, expectedOfferRevision: 0 },
  });
  if (stalePut.status() !== 409) {
    throw new Error(`Expected 409 for stale rev=0 overwrite, got ${stalePut.status()}`);
  }
  const putRes = await adminPage.request.put(`${WEB_URL}/api/v1/commerce/admin/courses/${courseId}/offer`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { accessMode: 'paid', priceMinor: 7500, currency: 'SAR', status: 'active', isVisible: true, expectedOfferRevision: 1 },
  });
  if (!putRes.ok()) throw new Error(`PUT offer failed: ${putRes.status()} ${await putRes.text()}`);

  // Non-entitled other student sees 75 SAR and locked lesson; buyer entitlement still preserved
  const otherCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const otherPage = await otherCtx.newPage();
  await registerAndLoginUI(otherPage, 'Other Student', `other-${runId}@almeaa.test`, 'student');
  await otherPage.goto(`${WEB_URL}/course/${courseId}`, { waitUntil: 'domcontentloaded' });
  await otherPage.getByTestId('course-price-label').waitFor({ state: 'visible', timeout: 15000 });
  const updatedPriceText = await otherPage.getByTestId('course-price-label').innerText();
  if (!updatedPriceText.includes('75')) {
    throw new Error(`Expected non-entitled student to see 75, got "${updatedPriceText}"`);
  }
  const lockedLessonRes = await otherPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${courseId}/lessons/${lesson.id}`);
  if (lockedLessonRes.status() !== 404 && lockedLessonRes.status() !== 403) {
    throw new Error(`Expected non-entitled student lesson access blocked, got ${lockedLessonRes.status()}`);
  }

  // Admin records full refund via ACTUAL UI -> revokes buyer's entitlement
  await adminPage.reload({ waitUntil: 'domcontentloaded' });
  const paidCard = adminPage.locator('section', { hasText: 'المدفوعات والانعكاسات الموثقة' }).locator('article', { hasText: `دورة التسعير ${runId}` }).first();
  await paidCard.getByRole('button', { name: 'تسجيل استرداد كامل' }).click();
  await adminPage.getByText('تم تسجيل الاسترداد الكامل وإلغاء الوصول المرتبط بالدفع.').waitFor({ state: 'visible', timeout: 15000 });

  const buyerAfterRefund = await (await buyerPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${courseId}`)).json();
  if (buyerAfterRefund.course.access?.allowed) {
    throw new Error('Expected buyer access revoked after UI full refund');
  }
  const revokedLessonRes = await buyerPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${courseId}/lessons/${lesson.id}`);
  if (revokedLessonRes.status() !== 404 && revokedLessonRes.status() !== 403) {
    throw new Error(`Expected refunded buyer lesson access blocked, got ${revokedLessonRes.status()}`);
  }

  console.log('COURSE_PRICING_REAL_STACK_PASS');
} finally {
  await browser?.close().catch(() => {});
  viteProc?.kill();
  apiProc?.kill();
  await redis?.stop?.().catch(() => {});
}
process.exit(0);
