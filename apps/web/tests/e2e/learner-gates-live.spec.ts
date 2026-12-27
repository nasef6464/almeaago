import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const qa = '/api/v1/questions';
const restart = '/api/v1/assessment-attempts/self';
const longFormula = String.raw`\(1s^2\,2s^2\,2p^6\,3s^2\,3p^6\,4s^2\,3d^{10}\,4p^6\,5s^2\,4d^{10}\,5p^6\)`;
const shortWideFormula = String.raw`\(WWWWWWWWWWWWWWWWWWWWWWWWWWWW\)`;
const primeExplanation = String.raw`الاشتقاق \(f'(x)\) والتأكيد \(a<b\).`;

interface LiveQuestion { id: string; version: number; text: string; options: { index: number; text: string }[] }
interface Attempt { id: string; questions: LiveQuestion[] }

const viewports = [[320, 760], [390, 844], [820, 1180], [1440, 900]] as const;
const expectedRows = [
  [4, 4, 2, 2], // a long formula needs the whole card on narrow screens
  [4, 2, 2, 2], // prose of medium length can use two columns where it fits
  [2, 2, 1, 1], // four compact choices keep the existing desktop row
  [1, 1, 1, 1], // two compact choices stay side by side
] as const;
const optionSets = [
  ['خيار أول', longFormula, 'خيار ثالث', 'خيار رابع'],
  ['خيار أول', 'خيار متوسط: كمية الماء المتبقية بعد انتهاء التجربة', shortWideFormula, 'خيار رابع'],
  ['خيار أول', 'خيار ثاني', 'خيار ثالث', 'خيار رابع'],
  ['خيار أول', 'خيار ثاني'],
];

function expectNoSolution(attempt: Attempt) {
  const privateFields = /"(?:correctOptionIndex|correct|isCorrect|explanation|hint|solvingStrategy)"\s*:/;
  expect(JSON.stringify(attempt)).not.toMatch(privateFields);
}

async function checkDuringAttempt(page: Page, attempt: Attempt) {
  expectNoSolution(attempt);
  const path = `/api/v1/assessment-attempts/${attempt.id}`;
  const current = await page.request.get(path);
  expect(current.status()).toBe(200);
  expectNoSolution((await current.json()).attempt);
  expect((await page.request.get(`${path}/review`)).status()).toBe(404);
  await expect(page.getByText('الشرح:', { exact: true })).toHaveCount(0);
  await expect(page.getByText('الإجابة الصحيحة', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/الشرح الأول|التأكيد/)).toHaveCount(0);
}

async function login(page: Page, email: string) {
  await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.getByRole('banner').getByRole('button', { name: 'تسجيل الدخول', exact: true }).click({ timeout: 25_000 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const result = page.waitForResponse(r => r.url().endsWith('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await result).status()).toBe(200);
  const session = await page.request.get('/api/v1/auth/me');
  expect(session.status()).toBe(200);
  expect((await session.json()).user.email).toBe(email);
}

async function csrf(page: Page) {
  const response = await page.request.get('/api/v1/auth/csrf');
  expect(response.status()).toBe(200);
  return { 'X-CSRF-Token': (await response.json()).csrfToken as string };
}

async function workflow(page: Page, id: string, expectedCurrentVersion: number, status: string, reviewerNotes = '') {
  return page.request.patch(`${qa}/${id}/workflow`, { headers: await csrf(page), data: { expectedCurrentVersion, status, reviewerNotes } });
}

async function openQuiz(page: Page, params: URLSearchParams): Promise<Attempt> {
  await page.goto(`/quiz?${params}`, { waitUntil: 'domcontentloaded' });
  const response = page.waitForResponse(r => r.url().endsWith(restart) && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'ابدأ الاختبار الذاتي الآن' }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  return (await result.json()).attempt;
}

async function finishQuiz(page: Page) {
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByText('درجتك', { exact: true })).toBeVisible();
}

async function checkLayout(page: Page, info: TestInfo, q: LiveQuestion, position: number, fixture: number) {
  const card = page.getByRole('heading', { name: q.text, exact: true }).locator('xpath=ancestor::section[1]');
  const option = card.getByRole('button').filter({ has: page.getByText('B', { exact: true }) });
  const choices = card.locator('button[aria-pressed]');
  for (const [size, [width, height]] of viewports.entries()) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect.soft(card.getByText(`السؤال ${position} من 4`, { exact: true })).toHaveCount(0, { timeout: 1500 });
    if (fixture === 0) await expect.soft(card.getByText('رقم السؤال في المصدر: 85', { exact: true })).toHaveCount(0, { timeout: 1500 });
    await expect(choices).toHaveCount(optionSets[fixture].length);
    for (const label of ['A', 'B', 'C', 'D'].slice(0, optionSets[fixture].length)) {
      await expect(card.getByText(label, { exact: true })).toBeVisible();
    }
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('main')!).direction)).toBe('rtl');
    const layout = await choices.evaluateAll(buttons => {
      const tops = buttons.map(button => Math.round(button.getBoundingClientRect().top));
      const insets = buttons.map(button => {
        const buttonBox = button.getBoundingClientRect();
        const label = button.querySelector('.h-7')!.getBoundingClientRect();
        const radio = button.querySelector('.attempt-choice-indicator')!.getBoundingClientRect();
        return [buttonBox.right - label.right, radio.left - buttonBox.left];
      });
      const aligned = insets.every(([label, radio]) => Math.abs(label - insets[0][0]) <= 1 && Math.abs(radio - insets[0][1]) <= 1);
      return { rows: new Set(tops).size, aligned, pageFits: document.documentElement.scrollWidth <= innerWidth + 1 };
    });
    expect.soft(layout, `fixture ${fixture + 1}, ${width}px`).toEqual({ rows: expectedRows[fixture][size], aligned: true, pageFits: true });
    if (fixture === 0) {
      const geometry = await option.evaluate(button => {
        const rect = button.getBoundingClientRect();
        const math = button.querySelector('.katex-html')!.getBoundingClientRect();
        const frame = button.querySelector('.katex-inline-wrapper')!.getBoundingClientRect();
        const choiceLabel = button.querySelector('.h-7')!.getBoundingClientRect();
        const radio = button.querySelector('.shrink-0.rounded-full')!.getBoundingClientRect();
        const overlap = (other: DOMRect) => math.left < other.right - 1 && math.right > other.left + 1 && math.top < other.bottom - 1 && math.bottom > other.top + 1;
        return { inside: math.left >= Math.max(rect.left, frame.left) - 1 && math.right <= Math.min(rect.right, frame.right) + 1, overlapsLabel: overlap(choiceLabel), overlapsRadio: overlap(radio) };
      });
      expect.soft(geometry, `math geometry at ${width}px`).toEqual({ inside: true, overlapsLabel: false, overlapsRadio: false });
      if (width === 320) {
        await option.focus();
        await option.press('Space');
        await expect(option).toHaveAttribute('aria-pressed', 'true');
      }
    }
    if (fixture === 1) {
      const wideChoice = card.getByRole('button').filter({ has: page.getByText('C', { exact: true }) });
      const wide = await wideChoice.evaluate(button => {
        const frame = button.querySelector<HTMLElement>('.katex-inline-wrapper')!;
        const frameBox = frame.getBoundingClientRect();
        const buttonBox = button.getBoundingClientRect();
        const radio = button.querySelector('.attempt-choice-indicator')!.getBoundingClientRect();
        const math = button.querySelector('.katex-html')!.getBoundingClientRect();
        const fitsFrame = math.left >= frameBox.left - 1 && math.right <= frameBox.right + 1;
        const overflow = getComputedStyle(frame).overflowX;
        const contentWidth = frame.scrollWidth - frame.clientWidth;
        frame.scrollLeft = contentWidth;
        const end = frame.scrollLeft;
        frame.scrollLeft = 0;
        return {
          inside: frameBox.left >= buttonBox.left && frameBox.right <= buttonBox.right,
          clearOfRadio: frameBox.left >= radio.right - 1 || frameBox.bottom <= radio.top || frameBox.top >= radio.bottom,
          fullyReachable: fitsFrame || (overflow === 'auto' && contentWidth > 1 && end >= contentWidth - 1),
          needsScroll: contentWidth > 1,
        };
      });
      expect.soft(wide, `short-source wide rendered formula at ${width}px`).toMatchObject({ inside: true, clearOfRadio: true, fullyReachable: true, ...(width === 390 ? { needsScroll: true } : {}) });
      if (width === 390) {
        await wideChoice.evaluate(button => button.scrollIntoView({ block: 'center', inline: 'nearest' }));
        await wideChoice.screenshot({ path: info.outputPath('attempt-short-wide-390.png') });
      }
    }
    if (fixture < 3) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: info.outputPath(`attempt-${fixture + 1}-${width}.png`), fullPage: true });
      if (fixture === 0 && width === 320) {
        await option.evaluate(button => button.scrollIntoView({ block: 'center', inline: 'nearest' }));
        await page.screenshot({ path: info.outputPath('attempt-1-320-scrolled.png') });
      }
    }
  }
}

test('learners keep the approved revision and all four gates pass on the real stack', async ({ page: admin, browser, baseURL }, info) => {
  test.skip(process.env.LEARNER_GATES_LIVE !== '1', 'requires disposable Go API, PostgreSQL and Redis');
  test.setTimeout(115_000);
  admin.setDefaultTimeout(8_000);
  if (!baseURL || new URL(baseURL).hostname !== '127.0.0.1') throw new Error('Local loopback web origin is required');
  const context = await browser.newContext({ baseURL });
  const student = await context.newPage();
  student.setDefaultTimeout(8_000);
  const adminEmail = process.env.QF7_ADMIN_EMAIL!;
  const studentEmail = process.env.QF7_STUDENT_EMAIL!;
  await login(admin, adminEmail);
  await login(student, studentEmail);
  const boot = await admin.request.get('/api/v1/taxonomy/admin/bootstrap');
  expect(boot.status()).toBe(200);
  const taxonomy = await boot.json() as { subjects: { id: string; pathId: string; code: string; status: string }[]; skills: { id: string; subjectId: string; status: string; kind: string }[] };
  const subject = taxonomy.subjects.find(s => s.code === 'QNT' && s.status === 'active')!;
  const skill = taxonomy.skills.find(s => s.subjectId === subject.id && s.status === 'active' && s.kind === 'main')!;
  const scope = { pathId: subject.pathId, subjectId: subject.id };
  const bankKey = `GATE-${randomUUID().slice(0, 8).toUpperCase()}`;
  const bank = await admin.request.post(`${qa}/collections`, { headers: await csrf(admin), data: { ...scope, name: bankKey, color: "blue", rule: { source: bankKey }, showPractice: true } });
  expect(bank.status(), await bank.text()).toBe(200);
  const collectionId = (await bank.json()).item.id as string;
  const makeVersion = (i: number) => ({ ...scope, type: 'mcq', text: `التمرين الاصطناعي ${i}`, explanation: 'الشرح الأول',
    hint: 'تلميح داخلي', solvingStrategy: 'أسلوب داخلي', correctOptionIndex: 0, difficulty: 'medium', source: bankKey,
    sourceMeta: { learnerPresentation: { ...(i < 3 ? { questionNumber: String(i === 1 ? 85 : 47) } : {}), showQuestionNumber: i !== 3, optionLabelStyle: 'latin', mathDirection: 'ltr' } },
    options: optionSets[i - 1].map(text => ({ text })),
    skillLinks: [{ skillId: skill.id, relationType: 'main' }],
  });
  const ids: string[] = [];
  for (const i of [1, 2, 3, 4]) {
    const response = await admin.request.post(qa, { headers: await csrf(admin), data: { questionCode: `${bankKey}-${i}`, ownerType: 'platform', version: makeVersion(i) } });
    expect(response.status(), await response.text()).toBe(201);
    const id = (await response.json()).question.id as string;
    ids.push(id);
    expect((await workflow(admin, id, 1, 'pending_review')).status()).toBe(200);
    expect((await student.request.get(`${qa}/${id}`)).status()).toBe(404);
    expect((await workflow(admin, id, 1, 'approved')).status()).toBe(200);
  }

  const params = new URLSearchParams({ mode: 'self', ...scope, collectionId, questionCount: '4', timeLimit: '20' });
  const before = await openQuiz(student, params);
  expect(before.questions.every(q => q.version === 1)).toBe(true);
  await checkDuringAttempt(student, before);
  for (const [index, q] of before.questions.entries()) {
    await expect(student.getByRole('heading', { name: q.text, exact: true })).toBeVisible();
    await checkLayout(student, info, q, index + 1, ids.indexOf(q.id));
    const saved = student.waitForResponse(response => response.url().endsWith(`/answers/${q.id}`) && response.request().method() === 'PUT');
    await student.getByRole('button', { name: /خيار أول/ }).click();
    await expect(student.getByRole('button', { name: /خيار أول/ })).toHaveAttribute('aria-pressed', 'true');
    const savedResponse = await saved;
    expect(savedResponse.status()).toBe(200);
    expectNoSolution((await savedResponse.json()).attempt);
    if (index < before.questions.length - 1) await student.getByRole('button', { name: 'التالي' }).click();
  }
  await checkDuringAttempt(student, before);

  await admin.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
  await admin.getByLabel('بحث بنك الأسئلة').fill(`${bankKey}-1`);
  const row = admin.getByRole('row').filter({ hasText: `${bankKey}-1` });
  await row.getByRole('button',{name:'فتح وتفاصيل'}).click();
  await admin.getByRole('button', { name: 'تعديل نص السؤال والمعادلات والخيارات', exact: true }).click();
  await admin.getByLabel('تعديل نص السؤال', { exact: true }).fill('التمرين الاصطناعي المراجع');
  await admin.getByLabel('تعديل شرح السؤال', { exact: true }).fill(primeExplanation);
  await admin.getByRole('radio', { name: 'تحديد الخيار 2 كإجابة صحيحة', exact: true }).check();
  const saved = admin.waitForResponse(r => r.url().endsWith(`${qa}/${ids[0]}/versions`) && r.request().method() === 'POST');
  await admin.getByRole('button', { name: 'حفظ التعديل كإصدار جديد' }).click();
  const savedResponse = await saved;
  expect(savedResponse.status()).toBe(200);
  expect((await savedResponse.json()).question).toMatchObject({ currentVersion: 2, workflowStatus: 'pending_review' });
  const draft = await admin.request.get(`${qa}/${ids[0]}/staff`);
  const draftVersion = (await draft.json()).question.version;
  expect(draftVersion.correctOptionIndex).toBe(1);
  expect(draftVersion.explanation).toMatch(/f(?:'|&#(?:39|x27);)\(x\)/);
  const replay = await admin.request.post(`${qa}/${ids[0]}/versions`, { headers: await csrf(admin), data: savedResponse.request().postDataJSON() });
  expect(replay.status()).toBe(409);
  expect((await workflow(admin, ids[0], 1, 'approved')).status()).toBe(409);

  const pendingContext = await browser.newContext({ baseURL });
  const pendingLearner = await pendingContext.newPage();
  pendingLearner.setDefaultTimeout(8_000);
  await login(pendingLearner, studentEmail);
  const stillLive = await pendingLearner.request.get(`${qa}/${ids[0]}`);
  expect.soft(stillLive.status()).toBe(200);
  if (stillLive.ok()) {
    const visible = (await stillLive.json()).question;
    expect(visible).toMatchObject({ version: 1, text: makeVersion(1).text });
    for (const field of ['correctOptionIndex', 'explanation', 'hint', 'solvingStrategy']) expect(visible).not.toHaveProperty(field);
    const pendingAttempt = await openQuiz(pendingLearner, params);
    expect(pendingAttempt.questions.find(q => q.id === ids[0])).toMatchObject({ version: 1, text: makeVersion(1).text });
  }
  await pendingContext.close();
  expect((await student.request.get(`${qa}/${ids[0]}/staff`)).status()).toBe(403);
  // Approve only the synthetic second revision. The existing attempt still scores v1.
  expect((await workflow(admin, ids[0], 2, 'approved')).status()).toBe(200);
  expect((await (await student.request.get(`${qa}/${ids[0]}`)).json()).question).toMatchObject({ version: 2, text: 'التمرين الاصطناعي المراجع' });
  await finishQuiz(student);
  const oldReview = await student.request.get(`/api/v1/assessment-attempts/${before.id}/review`);
  expect(oldReview.status()).toBe(200);
  const oldDetail = (await oldReview.json()).detail;
  expect(oldDetail.result.correctAnswers).toBe(4);
  expect(oldDetail.questions.find((q: { questionId: string }) => q.questionId === ids[0])).toMatchObject({ questionVersion: 1 });

  const after = await openQuiz(student, params);
  expect(after.questions.find(q => q.id === ids[0])).toMatchObject({ version: 2 });
  await checkDuringAttempt(student, after);
  await finishQuiz(student);
  await expect(student.getByText('الشرح:', { exact: true })).toHaveCount(0);
  await student.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  const review = student.getByRole('region', { name: 'السؤال الحالي' });
  const changedPosition = after.questions.findIndex(q => q.id === ids[0]);
  for (let i = 0; i < changedPosition; i++) await review.getByRole('button', { name: 'التالي' }).click();
  await expect(review.getByText('التمرين الاصطناعي المراجع', { exact: true })).toBeVisible();
  const submittedReview = await student.request.get(`/api/v1/assessment-attempts/${after.id}/review`);
  expect(submittedReview.status()).toBe(200);
  const submittedDetail = (await submittedReview.json()).detail;
  expect(submittedDetail.questions.find((q: { questionId: string }) => q.questionId === ids[0])).toMatchObject({ questionVersion: 2, correctOptionIndex: 1 });
  await review.getByRole('button', { name: 'إظهار الملاحظات' }).click();
  await expect(review.getByText('الشرح:')).toBeVisible();
  const explanation = review.getByText('الشرح:', { exact: true }).locator('..');
  await expect.soft(explanation.locator('.katex')).toHaveCount(2, { timeout: 1500 });
  expect.soft(await explanation.locator('annotation').allTextContents()).toEqual(["f'(x)", 'a<b']);
  expect(await explanation.innerText()).not.toContain('&#39;');
  await review.screenshot({ path: info.outputPath('explanation.png') });
  await context.close();
});
