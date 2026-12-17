import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('Run only against an isolated seeded local stack (E2E_ISOLATED_STACK=1).');
}
for (const name of ['REAL_STACK_URL', 'REAL_STACK_API_URL', 'REAL_STACK_DB_URL']) {
  const url = new URL(process.env[name]);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), `${name} must be loopback`);
}
const base = new URL(process.env.REAL_STACK_URL).origin;
const api = (path) => `${base}/api/v1/${path}`;
const pathId = '018f0000-0000-7000-a000-000000000001';
const subjectId = '018f0000-0000-7000-b000-000000000001';
const skillLinks = [{ skillId: '018f0000-0000-7000-c000-000000000001', relationType: 'main' }];
const suffix = randomUUID();
const options = ['2', '4', '6', '8'];
const text = 'ما ناتج جمع اثنين واثنين؟';
const rows = [
  { key: 'CLEAR', update: { year: null }, initialYear: 2026, expectedYear: null, expectedVersion: 2 },
  { key: 'INHERIT', update: {}, initialYear: 2026, expectedYear: 2026, expectedVersion: 1 },
  { key: 'SET', update: { year: 2024 }, initialYear: null, expectedYear: 2024, expectedVersion: 2 },
].map((row, i) => ({
  ...row,
  input: {
    existingQuestionCode: `YEAR-${row.key}-${suffix}`, number: i + 1, section: 1, stars: 1, page: 1,
    tagArabic: 'الأعداد', text, options, correctIndex: 1, explanation: '٢ + ٢ = ٤.',
    hint: 'اجمع العددين.', solvingStrategy: 'استخدم العد.', difficulty: 'easy',
    aiContext: { readableText: text, speechText: text, visualDescription: 'لا رسم', optionTexts: options,
      mathExpressions: [], concepts: ['الجمع'], requiredData: ['العددان'] },
    figure: null, ...row.update,
  },
}));

async function login(browser, role) {
  const email = process.env[`E2E_${role}_EMAIL`];
  const password = process.env[`E2E_${role}_PASSWORD`];
  assert.ok(email && password, `Missing local ${role} fixture credentials`);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}/login`);
  await page.locator('#smart-login-input').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.includes('/login'));
  return page;
}

async function body(response) {
  assert.ok(response.ok(), `HTTP ${response.status()} ${new URL(response.url()).pathname}: ${await response.text()}`);
  return await response.json();
}

const browser = await chromium.launch();
try {
  const admin = await login(browser, 'ADMIN');
  const { csrfToken } = await body(await admin.request.get(api('auth/csrf')));
  const headers = { 'X-CSRF-Token': csrfToken };
  for (const row of rows) {
    const item = row.input;
    const version = {
      pathId, subjectId, type: 'mcq', text, options: options.map((option) => ({ text: option })),
      correctOptionIndex: item.correctIndex, year: row.initialYear, difficulty: item.difficulty,
      explanation: item.explanation, hint: item.hint, solvingStrategy: item.solvingStrategy, aiContext: item.aiContext,
      skillLinks, source: 'Synthetic fixture', revisionNote: `تحديث مكتوب للسؤال ${item.number} من ملف تحديثات الأسئلة.`,
      sourceMeta: {
        writtenUpdate: { questionNumber: item.number, section: item.section, stars: item.stars, page: item.page,
          tagArabic: item.tagArabic, figureDescription: '', figureFileStem: '', figureSha256: '', figureAssetSha256: '', correctionNote: '' },
        learnerPresentation: { questionNumber: String(item.number), showQuestionNumber: true, showOptionLabels: true,
          optionLabelStyle: 'latin', optionLabels: ['A', 'B', 'C', 'D'], showOptionText: true },
      },
    };
    const created = await body(await admin.request.post(api('questions'), {
      headers, data: { questionCode: item.existingQuestionCode, ownerType: 'platform', version },
    }));
    row.id = created.question.id;
    for (const status of ['pending_review', 'approved']) {
      await body(await admin.request.patch(api(`questions/${row.id}/workflow`), {
        headers, data: { expectedCurrentVersion: 1, status, reviewerNotes: 'Synthetic fixture' },
      }));
    }
  }
  const writes = [];
  let clearPayload;
  admin.on('response', async (response) => {
    if (/\/questions\/[^/]+\/versions$/.test(response.url()) && response.request().method() === 'POST') {
      const payload = response.request().postDataJSON();
      if (payload.version.year === null) clearPayload = payload;
      writes.push({ status: response.status(), year: payload.version.year });
    }
  });
  await admin.goto(`${base}/admin-dashboard/questions`);
  const panel = admin.getByRole('region', { name: 'تحديث أسئلة موجودة بملف مكتوب' });
  const check = async () => {
    await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({ name: 'synthetic-year.json',
      mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rows.map((row) => row.input))) });
    await panel.getByRole('button', { name: 'فحص التحديثات قبل التنفيذ' }).click();
    await expect(panel.getByRole('status')).toContainText(/اكتمل الفحص: 3/);
  };
  await check();
  await expect(panel.getByText('جاهز للتحديث', { exact: true })).toHaveCount(2);
  await expect(panel.getByText('محدث أصلًا', { exact: true })).toHaveCount(1);
  assert.deepEqual(writes, []);
  const execute = panel.getByRole('button', { name: 'تنفيذ تحديث الأسئلة' });
  await execute.click();
  await expect(panel.getByRole('status')).toContainText(/اكتمل تحديث الأسئلة: 3 من 3/);
  assert.deepEqual(writes, [{ status: 200, year: null }, { status: 200, year: 2024 }]);

  await admin.reload();
  await check();
  await expect(panel.getByText('محدث أصلًا', { exact: true })).toHaveCount(3);
  if (process.env.E2E_SCREENSHOTS_DIR) {
    for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
      await admin.setViewportSize({ width, height });
      assert.equal(await admin.locator('html').getAttribute('dir'), 'rtl');
      await panel.screenshot({ path: join(process.env.E2E_SCREENSHOTS_DIR, `written-update-year-${width}.png`) });
    }
  }
  await execute.click();
  await expect(panel.getByRole('status')).toContainText(/اكتمل تحديث الأسئلة: 3 من 3/);
  assert.equal(writes.length, 2);
  const student = await login(browser, 'STUDENT');
  const studentCsrf = await body(await student.request.get(api('auth/csrf')));
  const denied = await student.request.post(api(`questions/${rows[0].id}/versions`), {
    headers: { 'X-CSRF-Token': studentCsrf.csrfToken },
    data: { expectedCurrentVersion: 2, version: { ...clearPayload.version, year: 2200 } },
  });
  assert.equal(denied.status(), 403);
  for (const row of rows) {
    const staff = (await body(await admin.request.get(api(`questions/${row.id}/staff`)))).question;
    assert.equal(staff.version.year, row.expectedYear);
    assert.equal(staff.currentVersion, row.expectedVersion);
    assert.equal(staff.workflowStatus, 'approved');
    const learner = (await body(await student.request.get(api(`questions/${row.id}`)))).question;
    assert.equal(learner.text, text);
    assert.deepEqual(learner.options.map((option) => option.text), options);
    assert.equal(learner.correctOptionIndex, undefined);
  }
  console.log('PASS: authenticated browser Check/Execute/recheck, HTTP nullable year round trip, and safe learner reads.');
} finally {
  await browser.close();
}
