/**
 * Critical user journeys — REAL-STACK Playwright acceptance tests.
 *
 * These tests drive the real React UI against a real local stack
 * (Vite + Go API + isolated PostgreSQL/Redis). No product API is mocked,
 * intercepted, or bypassed; authentication happens through the login form.
 *
 * They are OPT-IN: without E2E_REAL_STACK=1 every test is skipped, so the
 * default mocked e2e suite / CI is unaffected. See README-real-stack.md in
 * this folder for stack setup and the full variable list.
 *
 * Quick run (from apps/web, stack already up on 127.0.0.1:5173):
 *   E2E_REAL_STACK=1 E2E_SEED_PASSWORD='<seed password>' \
 *     npx playwright test tests/e2e/critical-journeys-real-stack.spec.ts --workers=1
 *
 * Fixture notes (why the tests are repeatable):
 * - The free-exam journey registers a brand-new student on every run, so it
 *   never exhausts the seed student's attempt quota.
 * - The parent journey reads the seed child's already-submitted result
 *   (seed precondition, documented in README-real-stack.md).
 * - The admin journey creates uniquely named path/subject fixtures and
 *   leaves the path hidden at the end (its own cleanup).
 * - Tests run serially; the isolation test reuses the result URL produced
 *   by the free-exam journey, so run the whole file, not single tests.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

const ENABLED = process.env.E2E_REAL_STACK === '1';
const SEED_PASSWORD = process.env.E2E_SEED_PASSWORD ?? '';
const STUDENT_EMAIL = process.env.E2E_STUDENT_EMAIL ?? 'student@almeaa.com';
const PARENT_EMAIL = process.env.E2E_PARENT_EMAIL ?? 'parent@almeaa.com';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@almeaa.com';
const PATH_NAME = process.env.E2E_PATH_NAME ?? 'مسار SAMAR-TEST المعدّل';
const SUBJECT_NAME = process.env.E2E_SUBJECT_NAME ?? 'مادة SAMAR-TEST المعدّلة';
const FREE_EXAM_TITLE = process.env.E2E_FREE_EXAM_TITLE ?? 'اختبار SAMAR-TEST العادي المجاني';
const PAID_MOCK_TITLE = process.env.E2E_PAID_MOCK_TITLE ?? 'محاكي SAMAR-TEST المدفوع';

test.describe.configure({ mode: 'serial' });
test.skip(!ENABLED, 'real-stack only: set E2E_REAL_STACK=1 (see README-real-stack.md)');
test.skip(ENABLED && !SEED_PASSWORD, 'E2E_SEED_PASSWORD is required (never hard-code it)');

test.beforeAll(() => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173';
  const host = new URL(base).hostname;
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error(`Refusing to run real-stack journeys against non-loopback host: ${host}`);
  }
});

test.beforeEach(async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
});

/** Header links can sit under a fixed announcement banner; a DOM click is
 *  still the real UI handler, just without pointer-event interception. */
async function robustClick(locator: Locator): Promise<void> {
  await locator.first().waitFor({ state: 'visible', timeout: 20_000 });
  try {
    await locator.first().click({ timeout: 5_000 });
  } catch {
    await locator.first().evaluate((el) => (el as HTMLElement).click());
  }
}

async function openAuthDialog(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await robustClick(page.getByRole('button', { name: /تسجيل الدخول/ }));
  await expect(page.locator('input[placeholder*="example.com"]').first()).toBeVisible({
    timeout: 15_000,
  });
}

async function login(page: Page, email: string): Promise<void> {
  await openAuthDialog(page);
  await page.locator('input[placeholder*="example.com"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click();
}

async function registerFreshStudent(page: Page): Promise<string> {
  const email = `e2e-journey-${Date.now()}@almeaa.com`;
  await openAuthDialog(page);
  await robustClick(page.locator('button, a').filter({ hasText: /إنشاء حساب جديد/ }));
  await page.getByLabel('Name').fill('طالب رحلة آلية');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(SEED_PASSWORD);
  await page.getByLabel('Confirm Password').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'إنشاء حساب جديد', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  return email;
}

async function openSubjectExamsTab(page: Page): Promise<void> {
  await robustClick(page.locator('a').filter({ hasText: PATH_NAME }));
  await robustClick(page.locator('a, button').filter({ hasText: SUBJECT_NAME }));
  await robustClick(page.locator('button').filter({ hasText: /^الاختبارات$/ }));
  await expect(page.getByText(FREE_EXAM_TITLE).first()).toBeVisible({ timeout: 30_000 });
}

let submittedResultUrl = '';

test('student logs in through the real form and lands on the student dashboard', async ({
  page,
}) => {
  await login(page, STUDENT_EMAIL);
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  await expect(page.getByText('لوحة تحكم الطالب').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/مرحباً يا بطل/).first()).toBeVisible({ timeout: 20_000 });
});

test('fresh student starts the free exam, answers are saved, submits and sees the result', async ({
  page,
}) => {
  await registerFreshStudent(page);
  await expect(page.getByText('لوحة تحكم الطالب').first()).toBeVisible({ timeout: 20_000 });

  await openSubjectExamsTab(page);
  await expect(page.getByText('مجاني').first()).toBeVisible();
  await robustClick(page.locator('button').filter({ hasText: /^ابدأ الاختبار$/ }));

  await expect(page).toHaveURL(/\/assessment-attempts\//, { timeout: 30_000 });
  await expect(page.getByText(FREE_EXAM_TITLE).first()).toBeVisible({ timeout: 20_000 });

  // Answer every question; each answer must be persisted by the real API
  // (PUT .../answers/<questionId> -> 200) before moving on.
  for (let i = 0; i < 20; i += 1) {
    const option = page.locator('button[aria-pressed]').first();
    await expect(option).toBeVisible({ timeout: 20_000 });
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && /\/answers\//.test(r.url()),
      { timeout: 20_000 },
    );
    await option.click();
    expect((await saved).status()).toBe(200);
    await expect(option).toHaveAttribute('aria-pressed', 'true');

    const next = page.locator('button').filter({ hasText: /^التالي$/ }).first();
    if ((await next.count()) === 0 || !(await next.isEnabled())) break;
    const before = await page.locator('body').innerText();
    await next.click();
    // Stop when "next" no longer advances (last question).
    await page.waitForTimeout(800);
    const after = await page.locator('body').innerText();
    const qBefore = before.match(/السؤال \d+ من \d+/)?.[0];
    const qAfter = after.match(/السؤال \d+ من \d+/)?.[0];
    if (qBefore && qBefore === qAfter) break;
  }

  const submitted = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/submit$/.test(r.url()),
    { timeout: 60_000 },
  );
  await robustClick(page.locator('button').filter({ hasText: /^تسليم الاختبار$/ }));
  // A confirmation dialog may appear; confirm it if it does. (Observed both
  // behaviours on the local stack depending on entry button/state.)
  const confirm = page.locator('button').filter({ hasText: /نعم، قم بالتسليم/ }).first();
  for (let i = 0; i < 30; i += 1) {
    if (/\/assessment-results\//.test(page.url())) break;
    if ((await confirm.count()) > 0 && (await confirm.isVisible())) {
      await confirm.click();
      break;
    }
    await page.waitForTimeout(1_000);
  }
  expect((await submitted).status()).toBe(200);

  await expect(page).toHaveURL(/\/assessment-results\//, { timeout: 30_000 });
  await expect(page.getByText('نتيجة الاختبار').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(FREE_EXAM_TITLE).first()).toBeVisible();
  await expect(page.locator('body')).toContainText(/\d+(\.\d+)?%/);
  submittedResultUrl = page.url();
});

test('parent sees the linked child submitted result in نتائج الأبناء', async ({ page }) => {
  await login(page, PARENT_EMAIL);
  await expect(page).toHaveURL(/\/parent-dashboard/, { timeout: 30_000 });
  await expect(page.getByText('لوحة ولي الأمر').first()).toBeVisible({ timeout: 20_000 });

  await robustClick(page.locator('button, a').filter({ hasText: /^نتائج الأبناء$/ }));
  // Seed precondition: the linked seed child has a submitted attempt of the
  // free exam; the parent must see its title and score breakdown, without
  // answer keys.
  await expect(page.getByText(FREE_EXAM_TITLE).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('body')).toContainText(/صحيح: \d+/);
  await expect(page.locator('body')).toContainText(/\d+%/);
});

test('paid mock exam is blocked for a student without entitlement', async ({ page }) => {
  await login(page, STUDENT_EMAIL);
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  await page.goto('/dashboard?tab=mock-exams', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(PAID_MOCK_TITLE).first()).toBeVisible({ timeout: 30_000 });

  const attemptPost = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/attempts$/.test(r.url()),
    { timeout: 30_000 },
  );
  await robustClick(page.locator('button').filter({ hasText: /ابدأ المحاكية/ }));
  // Server-side entitlement gate: starting must be refused, and the student
  // must stay out of any attempt screen.
  expect((await attemptPost).status()).toBe(403);
  await expect(page).not.toHaveURL(/\/assessment-attempts\//);
  await expect(page.locator('body')).toContainText(/Forbidden|غير متاح|مدفوع|اشتراك/);
});

test('another student cannot open the submitted result of a different student', async ({
  page,
}) => {
  test.skip(!submittedResultUrl, 'needs the free-exam journey result; run the whole file');
  await login(page, STUDENT_EMAIL);
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  await page.goto(submittedResultUrl, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toContainText(/Attempt not found|غير موجود|لا توجد/, {
    timeout: 30_000,
  });
  await expect(page.getByText('نتيجة الاختبار')).toHaveCount(0);
  await expect(page.getByText('درجتك')).toHaveCount(0);
});

test('admin creates a path and subject; published shows to the student, hidden disappears', async ({
  browser,
}) => {
  const stamp = Date.now().toString(36).toUpperCase();
  const pathName = `مسار E2E ${stamp}`;
  const subjectName = `مادة E2E ${stamp}`;

  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  await admin.setViewportSize({ width: 1440, height: 900 });
  await login(admin, ADMIN_EMAIL);
  await expect(admin).toHaveURL(/\/admin-dashboard/, { timeout: 30_000 });
  await robustClick(admin.locator('button, a').filter({ hasText: /إدارة المسارات/ }));
  await robustClick(admin.locator('button').filter({ hasText: /إضافة مسار جديد/ }));
  await admin.getByLabel('اسم المسار الجديد').fill(pathName);
  await admin.getByLabel('كود المسار الجديد').fill(`E2E${stamp}`);
  const pathCreated = admin.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/taxonomy\/admin\/paths$/.test(r.url()),
    { timeout: 30_000 },
  );
  await admin.locator('button').filter({ hasText: /^إنشاء المسار$/ }).first().click();
  expect((await pathCreated).status()).toBe(201);
  await expect(admin.getByText(pathName).first()).toBeVisible({ timeout: 30_000 });

  // Select the new path in the tree, then add a subject under it.
  await robustClick(admin.locator('button, div, a').filter({ hasText: pathName }).last());
  await expect(admin.getByText(`المواد المندرجة تحت ${pathName}`).first()).toBeVisible({
    timeout: 30_000,
  });
  await robustClick(admin.locator('button').filter({ hasText: /^إضافة مادة$/ }));
  await admin.locator('input[placeholder="مثال: القدرات الكمي"]').fill(subjectName);
  await admin.locator('input[placeholder="مثال: QUANT"]').fill(`S${stamp}`);
  const subjectCreated = admin.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/taxonomy\/admin\/subjects$/.test(r.url()),
    { timeout: 30_000 },
  );
  await admin.locator('button').filter({ hasText: /^حفظ المادة$/ }).first().click();
  expect((await subjectCreated).status()).toBe(201);
  await expect(admin.getByText(subjectName).first()).toBeVisible({ timeout: 30_000 });

  // Published: the student sees the path in navigation and the subject on
  // the path page.
  const studentCtx = await browser.newContext();
  const student = await studentCtx.newPage();
  await student.setViewportSize({ width: 1440, height: 900 });
  await login(student, STUDENT_EMAIL);
  await expect(student).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  const pathLink = student.locator('a').filter({ hasText: pathName }).first();
  await expect(pathLink).toBeVisible({ timeout: 30_000 });
  await robustClick(pathLink);
  await expect(student.getByText(subjectName).first()).toBeVisible({ timeout: 30_000 });
  await studentCtx.close();

  // Draft/hidden: hiding the path from the site must remove it from the
  // student's navigation (also this test's cleanup of its own fixture).
  await robustClick(admin.locator('button').filter({ hasText: /إخفاء المسار من الموقع/ }));
  await expect(
    admin.locator('button').filter({ hasText: /إظهار المسار على الموقع/ }).first(),
  ).toBeVisible({ timeout: 30_000 });
  await adminCtx.close();

  const student2Ctx = await browser.newContext();
  const student2 = await student2Ctx.newPage();
  await student2.setViewportSize({ width: 1440, height: 900 });
  await login(student2, STUDENT_EMAIL);
  await expect(student2).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  await expect(student2.getByText('لوحة تحكم الطالب').first()).toBeVisible({ timeout: 20_000 });
  await expect(student2.locator('a').filter({ hasText: pathName })).toHaveCount(0);
  await student2Ctx.close();
});

// KNOWN PRODUCT DEFECT (documented, not a passing expectation):
// "حفظ والاستكمال لاحقًا" then resuming starts a NEW attempt and the saved
// answers are lost (phase1-b evidence: orphan in_progress attempt 1, resume
// created attempt 2). Un-fixme this once resume preserves the same attempt
// and its answers, then assert: same attempt id, prior answers still
// selected, submit shows them in the result.
test.fixme('resume after save-and-exit keeps the same attempt and its answers', async () => {
  // Intentionally not implemented as a green test while the defect exists.
});
