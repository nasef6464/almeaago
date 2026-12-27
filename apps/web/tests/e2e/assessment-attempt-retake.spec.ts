import { expect, test, type Page, type Route } from '@playwright/test';

const user = { id: 'student-1', email: 'student@example.com', name: 'طالب', status: 'active', avatarUrl: '', emailVerified: true, role: 'student', roles: ['student'] };

type QuestionText = { id: string; text: string };
const question = (q: QuestionText) => ({
  id: q.id,
  version: 1,
  sectionId: '',
  sortOrder: 1,
  points: 1,
  type: 'mcq',
  text: q.text,
  imageAssetId: '',
  imageAlt: '',
  optionsEmbeddedInImage: false,
  videoUrl: '',
  difficulty: 'easy',
  options: [{ index: 0, text: '٣', assetId: '' }, { index: 1, text: '٤', assetId: '' }],
});

const attempt = (id: string, number: number, q: QuestionText, status = 'in_progress') => ({
  id,
  assessmentId: 'assessment-1',
  assessmentVersion: 2,
  attemptNumber: number,
  status,
  title: 'محاكي كمي',
  startedAt: '2026-12-27T10:00:00Z',
  expiresAt: null,
  submittedAt: status === 'in_progress' ? null : '2026-12-27T10:05:00Z',
  showProgressBar: true,
  requireAnswerBeforeNext: false,
  allowQuestionReview: true,
  randomizeOptions: false,
  questions: [question(q)],
  answers: [],
});

const firstAttempt = attempt('attempt-1', 1, { id: 'q-1', text: 'سؤال المحاولة الأولى' });
const secondAttempt = attempt('attempt-2', 2, { id: 'q-2', text: 'سؤال المحاولة الجديدة' });
const finishedFirstAttempt = attempt('attempt-1', 1, { id: 'q-1', text: 'سؤال المحاولة الأولى' }, 'submitted');
const placementAttempt = { ...attempt('attempt-9', 1, { id: 'q-9', text: 'سؤال محاولة التحضير' }), placementId: 'placement-1' };
const expiredAttempt = attempt('attempt-1', 1, { id: 'q-1', text: 'سؤال المحاولة الأولى' }, 'expired');

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function mockShell(page: Page) {
  await page.route('**/api/v1/auth/me', route => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/assessment-attempts/*/questions/*/time', route => json(route, { timeSpentSeconds: 0 }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/submit', route => json(route, {
    result: { attemptId: 'attempt-1', score: 50, totalQuestions: 1, correctAnswers: 0, wrongAnswers: 1, unanswered: 0, passed: false, timeSpentSeconds: 12, finalizedAt: '2026-12-27T10:05:00Z' },
  }));
}

async function completeAttempt(page: Page) {
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await expect(page.getByRole('heading', { name: 'تم تسليم الاختبار' })).toBeVisible({ timeout: 30000 });
}

test('same-tab retake after completion starts a new attempt instead of replaying the finished one', async ({ page }) => {
  test.setTimeout(120_000);
  await mockShell(page);
  const startKeys: string[] = [];
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => {
    const startKey = (route.request().postDataJSON() as { startKey: string }).startKey;
    startKeys.push(startKey);
    // The API resolves a repeated start key back to the attempt it created, so a
    // tab that kept its key would be handed the finished attempt again.
    if (startKeys.length > 1 && startKey === startKeys[0]) return json(route, { attempt: finishedFirstAttempt });
    return json(route, { attempt: startKeys.length === 1 ? firstAttempt : secondAttempt });
  });

  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('سؤال المحاولة الأولى')).toBeVisible({ timeout: 30000 });
  await completeAttempt(page);

  // Retake in the same tab: the legacy start page is opened again from the
  // results page link, so sessionStorage still holds the old start key.
  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });

  await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('سؤال المحاولة الأولى')).toHaveCount(0);
  expect(startKeys).toHaveLength(2);
  expect(startKeys[1]).not.toBe(startKeys[0]);
});

test('a start key that already belongs to a finished attempt shows a completed state, never a replayable runner', async ({ page }) => {
  test.setTimeout(120_000);
  await mockShell(page);
  const startKeys: string[] = [];
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => {
    const startKey = (route.request().postDataJSON() as { startKey: string }).startKey;
    startKeys.push(startKey);
    // First load replays a finished attempt (for example one the server closed
    // after its deadline). Any later key is a genuinely new attempt.
    return json(route, { attempt: startKeys.length === 1 ? finishedFirstAttempt : secondAttempt });
  });

  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'تم إنهاء هذه المحاولة' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('سؤال المحاولة الأولى')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'بدء محاولة جديدة' })).toBeVisible();

  await page.getByRole('button', { name: 'بدء محاولة جديدة' }).click();

  await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible({ timeout: 30000 });
  expect(startKeys).toHaveLength(2);
  expect(startKeys[1]).not.toBe(startKeys[0]);
});

test('completing a placement attempt on the attempt route keeps the tab direct-start key', async ({ page }) => {
  test.setTimeout(120_000);
  await mockShell(page);
  const startKeys: string[] = [];
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => {
    const startKey = (route.request().postDataJSON() as { startKey: string }).startKey;
    startKeys.push(startKey);
    // A minted key would mean the direct-start key was thrown away and the API
    // would count another attempt; a preserved key resolves to the same attempt.
    return json(route, { attempt: startKey === startKeys[0] ? firstAttempt : secondAttempt });
  });
  await page.route('**/api/v1/assessment-attempts/attempt-9', route => json(route, { attempt: placementAttempt }));
  await page.route('**/api/v1/assessment-attempts/attempt-9/submit', route => json(route, {
    result: { attemptId: 'attempt-9', score: 0, totalQuestions: 1, correctAnswers: 0, wrongAnswers: 1, unanswered: 0, passed: false, timeSpentSeconds: 5, finalizedAt: '2026-12-27T10:05:00Z' },
  }));

  // The direct start page mints this tab's key for the assessment.
  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('سؤال المحاولة الأولى')).toBeVisible({ timeout: 30000 });

  // A placement attempt for the same assessment, finished in the same tab.
  await page.goto('/assessment-attempts/attempt-9', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('سؤال محاولة التحضير')).toBeVisible({ timeout: 30000 });
  await completeAttempt(page);

  // Back on the direct start page the original key must still be the one used.
  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('سؤال المحاولة الأولى')).toBeVisible({ timeout: 30000 });
  expect(startKeys).toHaveLength(2);
  expect(startKeys[1]).toBe(startKeys[0]);
});

test('a finished attempt whose results are hidden offers completion only, without a review link', async ({ page }) => {
  test.setTimeout(90_000);
  await mockShell(page);
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => json(route, { attempt: { ...finishedFirstAttempt, showResultsReport: false } }));

  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'تم إنهاء هذه المحاولة' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('تم تسجيل إكمال هذه المحاولة، ولا يمكن إعادتها من نفس التبويب. ابدأ محاولة جديدة إن أردت.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'عرض النتيجة والمراجعة' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'بدء محاولة جديدة' })).toBeVisible();
});

test('a timed-out direct attempt is finalized before any result link is shown', async ({ page }) => {
  test.setTimeout(120_000);
  await mockShell(page);
  let submits = 0;
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => json(route, { attempt: expiredAttempt }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/submit', route => {
    submits += 1;
    return json(route, {
      result: { attemptId: 'attempt-1', score: 0, totalQuestions: 1, correctAnswers: 0, wrongAnswers: 0, unanswered: 1, passed: false, timeSpentSeconds: 30, finalizedAt: '2026-12-27T10:05:00Z' },
    });
  });

  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });

  // The attempt's time ran out without a result, so the runner finalizes it and
  // shows the result instead of an empty or 404 result link.
  await expect(page.getByRole('heading', { name: 'تم تسليم الاختبار' })).toBeVisible({ timeout: 30000 });
  expect(submits).toBe(1);
  await expect(page.getByRole('heading', { name: 'انتهى وقت هذه المحاولة' })).toHaveCount(0);
});

test('a timed-out direct attempt whose finalization fails offers a retry instead of a result link', async ({ page }) => {
  test.setTimeout(120_000);
  await mockShell(page);
  let submits = 0;
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => json(route, { attempt: expiredAttempt }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/submit', route => {
    submits += 1;
    if (submits === 1) return json(route, { message: 'service unavailable' }, 503);
    return json(route, {
      result: { attemptId: 'attempt-1', score: 0, totalQuestions: 1, correctAnswers: 0, wrongAnswers: 0, unanswered: 1, passed: false, timeSpentSeconds: 30, finalizedAt: '2026-12-27T10:05:00Z' },
    });
  });

  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });

  await expect(page.getByRole('heading', { name: 'انتهى وقت هذه المحاولة' })).toBeVisible({ timeout: 30000 });
  await expect(page.getByText('تعذر تسليم المحاولة المنتهية. أعد المحاولة.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'عرض النتيجة والمراجعة' })).toHaveCount(0);

  await page.getByRole('button', { name: 'تسليم المحاولة الآن' }).click();

  await expect(page.getByRole('heading', { name: 'تم تسليم الاختبار' })).toBeVisible({ timeout: 30000 });
  expect(submits).toBe(2);
});

test('late expired recovery cannot replace another direct attempt in the same SPA', async ({ page }) => {
  await mockShell(page);
  let release!: () => void;
  let started!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const submitting = new Promise<void>(resolve => { started = resolve; });
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => json(route, { attempt: expiredAttempt }));
  await page.route('**/api/v1/assessments/assessment-2/attempts', route => json(route, { attempt: { ...secondAttempt, assessmentId: 'assessment-2' } }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/submit', async route => {
    started();
    await pending;
    await json(route, { result: { attemptId: 'attempt-1', score: 100, totalQuestions: 1, correctAnswers: 1, wrongAnswers: 0, unanswered: 0, passed: true, timeSpentSeconds: 30, finalizedAt: '2026-12-27T10:05:00Z' } });
  });
  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });
  await submitting;
  await page.evaluate(() => {
    history.pushState(null, '', '/assessments/assessment-2/start');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible();
  const key = await page.evaluate(() => sessionStorage.getItem('assessment-start:student-1:assessment-2'));
  expect(key).toBeTruthy();
  const response = page.waitForResponse(r => r.url().endsWith('/attempt-1/submit'));
  release();
  await response;
  await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'تم تسليم الاختبار' })).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('assessment-start:student-1:assessment-2'))).toBe(key);
});

test('reload after committed expiry with failed handoff retries the retained submission key', async ({ page }) => {
  await mockShell(page);
  let committed = false;
  const keys: string[] = [];
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => json(route, { attempt: committed ? finishedFirstAttempt : expiredAttempt }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/submit', route => {
    keys.push((route.request().postDataJSON() as { submissionKey: string }).submissionKey);
    if (!committed) {
      committed = true;
      return json(route, { message: 'service unavailable' }, 503);
    }
    return json(route, { result: { attemptId: 'attempt-1', score: 0, totalQuestions: 1, correctAnswers: 0, wrongAnswers: 0, unanswered: 1, passed: false, timeSpentSeconds: 30, finalizedAt: '2026-12-27T10:05:00Z' } });
  });
  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('تعذر تسليم المحاولة المنتهية. أعد المحاولة.')).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => keys.length).toBe(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  await expect(page.getByRole('heading', { name: 'تم إنهاء هذه المحاولة' })).toBeVisible();
});

test('late normal submit cannot replace a restarted attempt after returning to the same SPA route', async ({ page }) => {
  await mockShell(page);
  let release!: () => void;
  let started!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const submitting = new Promise<void>(resolve => { started = resolve; });
  let originalStart = '';
  let submits = 0;
  await page.route('**/api/v1/assessments/assessment-1/attempts', route => {
    const key = route.request().postDataJSON().startKey;
    if (!originalStart) originalStart = key;
    return json(route, { attempt: key !== originalStart ? secondAttempt : submits ? finishedFirstAttempt : firstAttempt });
  });
  await page.route('**/api/v1/assessments/assessment-2/attempts', route => json(route, { attempt: { ...secondAttempt, assessmentId: 'assessment-2' } }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/submit', async route => {
    submits += 1;
    if (submits === 1) { started(); await pending; }
    await json(route, { result: { attemptId: 'attempt-1', score: 100, totalQuestions: 1, correctAnswers: 1, wrongAnswers: 0, unanswered: 0, passed: true, timeSpentSeconds: 30, finalizedAt: '2026-12-27T10:05:00Z' } });
  });
  await page.goto('/assessments/assessment-1/start', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('سؤال المحاولة الأولى')).toBeVisible();
  await page.getByRole('button', { name: 'إنهاء الاختبار' }).click();
  await page.getByRole('button', { name: 'نعم، قم بالتسليم' }).click();
  await submitting;
  for (const id of ['assessment-2', 'assessment-1']) {
    await page.evaluate(id => {
      history.pushState(null, '', '/assessments/' + id + '/start');
      dispatchEvent(new PopStateEvent('popstate'));
    }, id);
    if (id === 'assessment-2') await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'تم إنهاء هذه المحاولة' })).toBeVisible();
  await page.getByRole('button', { name: 'بدء محاولة جديدة' }).click();
  await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible();
  const key = await page.evaluate(() => sessionStorage.getItem('assessment-start:student-1:assessment-1'));
  expect(key).toBeTruthy();
  expect(key).not.toBe(originalStart);
  const response = page.waitForResponse(r => r.url().endsWith('/attempt-1/submit'));
  release();
  await response;
  await expect(page.getByText('سؤال المحاولة الجديدة')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('assessment-start:student-1:assessment-1'))).toBe(key);
});
