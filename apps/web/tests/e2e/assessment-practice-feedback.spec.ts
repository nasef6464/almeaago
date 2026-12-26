import { expect, test, type Page, type Route } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

const user = { id: 'student-attempt-save', email: 'student@example.com', name: 'طالب', status: 'active', avatarUrl: '', emailVerified: true, role: 'student', roles: ['student'] };
const attempt = {
  id: 'attempt-save-1', assessmentId: 'assessment-save-1', assessmentVersion: 1,
  attemptNumber: 1, status: 'in_progress', title: 'اختبار حفظ الإجابات',
  startedAt: '2026-10-29T10:00:00Z', expiresAt: null, submittedAt: null,
  showProgressBar: true, requireAnswerBeforeNext: true, allowQuestionReview: true,
  randomizeOptions: true, practiceFeedbackMode: 'after_answer',
  questions: [
    { id: 'q-1', version: 1, sectionId: '', sortOrder: 0, points: 1, type: 'mcq', text: 'السؤال الأول', imageAssetId: '', imageAlt: '', optionsEmbeddedInImage: false, videoUrl: '', difficulty: 'easy', options: [{ index: 1, text: 'ثان', assetId: '' }, { index: 0, text: 'أول', assetId: '' }] },
    { id: 'q-2', version: 1, sectionId: '', sortOrder: 1, points: 1, type: 'mcq', text: 'السؤال الثاني', imageAssetId: '', imageAlt: '', optionsEmbeddedInImage: false, videoUrl: '', difficulty: 'easy', options: [{ index: 1, text: 'ثان', assetId: '' }, { index: 0, text: 'أول', assetId: '' }] },
  ],
  answers: [],
};
const savedAttempt = { ...attempt, answers: [{ questionId: 'q-1', selectedOptionIndex: 1, textAnswer: '', timeSpentSeconds: 0, markedForReview: false, lastSavedAt: '2026-10-29T10:01:00Z', answerLocked: true, feedback: { isCorrect: false, correctOptionIndex: 0, explanation: 'شرح موثّق من الخادم' } }] };
function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
async function setup(page: Page) {
  await installBaselineMocks(page);
  await page.route('**/api/v1/content/public-announcement-ads', route => json(route, { items: [] }));
  await page.route('**/api/v1/commerce/access/summary', route => json(route, { items: [] }));
  await page.route('**/api/v1/notifications/me?**', route => json(route, { items: [], unreadCount: 0 }));
  await page.route('**/api/v1/notifications/me/unread-count', route => json(route, { unreadCount: 0 }));
  await page.route('**/api/v1/notifications/stream', route => route.fulfill({ status: 204 }));
  await page.route('**/api/v1/auth/me', route => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/assessment-attempts/attempt-save-1/questions/*/time', route => json(route, { timeSpentSeconds: route.request().postDataJSON().timeSpentSeconds }));
  await page.route('**/api/v1/assessment-attempts/attempt-save-1', route => json(route, { attempt }));
  await page.route('**/api/v1/assessment-attempts/attempt-save-1/submit', route => json(route, { result: { attemptId: 'attempt-save-1', score: 50, totalQuestions: 2, correctAnswers: 1, wrongAnswers: 0, unanswered: 1, passed: true, timeSpentSeconds: 12, finalizedAt: '2026-10-29T10:02:00Z' } }));
}

for (const width of [390, 820, 1440]) {
  test(`practice reveals only a confirmed answer at ${width}px RTL`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    let server: typeof attempt | typeof savedAttempt = attempt;
    await page.route('**/api/v1/assessment-attempts/attempt-save-1', route => json(route, { attempt: server }));
    let release!: () => void;
    const gated = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/assessment-attempts/attempt-save-1/answers/q-1', async route => {
      const body = route.request().postDataJSON();
      expect(body.selectedOptionIndex).toBe(1);
      await gated;
      server = { ...savedAttempt, answers: [{ ...savedAttempt.answers[0], markedForReview: body.markedForReview }] };
      await json(route, { attempt: server });
    });
    await page.goto('/assessment-attempts/attempt-save-1');
    await expect(page.getByText('شرح موثّق من الخادم')).toHaveCount(0);
    await page.getByRole('button', { name: /ثان/ }).click();
    await expect(page.getByText('شرح موثّق من الخادم')).toHaveCount(0);
    release();
    await expect(page.getByText('شرح موثّق من الخادم')).toBeVisible();
    await expect(page.getByText('إجابتك غير صحيحة')).toBeVisible();
    await expect(page.getByText('أول', { exact: true }).last()).toBeVisible();
    await expect(page.getByRole('button', { name: /ثان/ })).toBeDisabled();
    await expect(page.getByRole('button', { name: /أول/ })).toBeDisabled();
    await page.getByRole('button', { name: 'مراجعة لاحقاً' }).click();
    await expect(page.getByRole('button', { name: 'معلّم للمراجعة' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('practice-feedback.png'), fullPage: true });
    await page.getByRole('button', { name: 'التالي' }).click();
    await expect(page.getByText('شرح موثّق من الخادم')).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('شرح موثّق من الخادم')).toBeVisible();
  });
}

test('practice feedback timing is selectable only for ordinary practice', async ({ page }) => {
  await page.route('**/api/v1/questions?**', route => json(route, { items: [], page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/questions/collections?**', route => json(route, { items: [] }));
  await page.goto('/tests/e2e/fixtures/assessment-save-workflow.html');
  const nav = page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'});
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await expect(page.getByLabel('التغذية الراجعة')).toHaveCount(0);
  await nav.getByRole('button',{name:'المعلومات الأساسية',exact:true}).click();
  await page.getByRole('button',{name:/وضع تدريب مرن/}).click();
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await expect(page.getByLabel('التغذية الراجعة')).toHaveValue('after_submission');
  await page.getByLabel('التغذية الراجعة').selectOption('after_answer');
  await expect(page.getByLabel('التغذية الراجعة')).toHaveValue('after_answer');
  const showAnswers = page.getByRole('checkbox', { name: 'إظهار الإجابة الصحيحة بعد حفظ كل إجابة' });
  const showExplanations = page.getByRole('checkbox', { name: 'إظهار التفسيرات والشروحات بعد حفظ كل إجابة' });
  await showAnswers.uncheck();
  await expect(showExplanations).toBeChecked();
  await showExplanations.uncheck();
  await expect(showAnswers).not.toBeChecked();
  await nav.getByRole('button',{name:'المعلومات الأساسية',exact:true}).click();
  await page.getByRole('button',{name:/وضع اختبار رسمي/}).click();
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  await expect(page.getByLabel('التغذية الراجعة')).toHaveCount(0);
});

for (const feedback of [
  { explanation: 'شرح فقط' },
  { isCorrect: false, correctOptionIndex: 0 },
  {},
]) {
  test(`practice respects separately omitted feedback fields ${JSON.stringify(feedback)}`, async ({ page }) => {
    await setup(page);
    await page.route('**/api/v1/assessment-attempts/attempt-save-1/answers/q-1', route => json(route, { attempt: { ...savedAttempt, answers: [{ ...savedAttempt.answers[0], feedback }] } }));
    await page.goto('/assessment-attempts/attempt-save-1');
    await page.getByRole('button', { name: /ثان/ }).click();
    await expect(page.getByRole('button', { name: /ثان/ })).toBeDisabled();
    await expect(page.getByText('تم حفظ الإجابة الأولى؛ لا يمكن تغييرها.')).toBeVisible();
    await expect(page.getByText('الإجابة الصحيحة:', { exact: true })).toHaveCount('correctOptionIndex' in feedback ? 1 : 0);
    await expect(page.getByText('شرح فقط')).toHaveCount('explanation' in feedback ? 1 : 0);
  });
}

test('after-submission practice retains ordinary editing and hides immediate feedback', async ({ page }) => {
  await setup(page);
  const deferred = { ...attempt, practiceFeedbackMode: 'after_submission' };
  await page.route('**/api/v1/assessment-attempts/attempt-save-1', route => json(route, { attempt: deferred }));
  let count = 0;
  await page.route('**/api/v1/assessment-attempts/attempt-save-1/answers/q-1', route => {
    count++;
    return json(route, { attempt: { ...deferred, answers: [{ ...savedAttempt.answers[0], answerLocked: false, feedback: undefined, selectedOptionIndex: route.request().postDataJSON().selectedOptionIndex }] } });
  });
  await page.goto('/assessment-attempts/attempt-save-1');
  await page.getByRole('button', { name: /ثان/ }).click();
  await expect(page.getByRole('button', { name: /أول/ })).toBeEnabled();
  await page.getByRole('button', { name: /أول/ }).click();
  await expect(page.getByRole('button', { name: /أول/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'التغذية الراجعة' })).toHaveCount(0);
  expect(count).toBe(2);
});
