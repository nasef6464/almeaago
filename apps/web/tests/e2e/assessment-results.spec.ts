import { expect, test, type Page, type Route } from '@playwright/test';
import { reviewVideoFixture } from './fixtures/review-video';

const user = {
  id: 'student-1',
  email: 'student@example.com',
  name: 'طالب',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'student',
  roles: ['student'],
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

async function auth(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf' }));
}

const historyItem = {
  attemptId: 'attempt-1',
  assessmentId: 'assessment-1',
  assessmentVersion: 2,
  title: 'محاكي كمي',
  attemptNumber: 1,
  score: 50,
  totalQuestions: 2,
  correctAnswers: 0,
  wrongAnswers: 1,
  unanswered: 1,
  passed: false,
  timeSpentSeconds: 90,
  finalizedAt: '2026-09-26T10:02:00Z',
  showResultsReport: true,
};

test('learner history is bounded and disabled review exposes no question content', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }));
  await page.route('**/api/v1/assessment-attempts/results?**', (route) =>
    json(route, { items: [historyItem], page: 1, limit: 20, hasMore: false }),
  );
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', (route) =>
    json(route, {
      detail: {
        result: historyItem,
        assessmentId: 'assessment-1',
        assessmentVersion: 2,
        title: 'محاكي كمي',
        attemptNumber: 1,
        allowQuestionReview: false,
        showAnswers: false,
        showExplanations: false,
        showResultsReport: true,
      },
    }),
  );

  await page.goto('/assessment-results');
  await expect(page.getByRole('heading', { name: 'اختباراتي' })).toBeVisible();
  await expect(page.getByText('محاكي كمي')).toBeVisible();
  await page.screenshot({ path: 'test-results/assessment-results-history-tablet.png', fullPage: true });
  await page.getByRole('link', { name: 'عرض النتيجة' }).click();
  await expect(
    page.getByText('مراجعة الأسئلة غير متاحة لهذا الاختبار وفق إعدادات النسخة التي أجريت عليها المحاولة.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'تفاصيل أكثر' }).click();
  await expect(page.getByRole('dialog', { name: 'تحليل المهارات' }).getByText('لا توجد مهارات موثقة لهذه المحاولة.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);
  const fallback = page.getByRole('link', { name: 'شارك نتيجتك وتحدّ أصدقاءك' });
  const shareURL = new URL((await fallback.getAttribute('href'))!);
  expect(shareURL.origin).toBe('https://wa.me');
  expect(shareURL.searchParams.get('text')).toContain('حققت 50% في اختبار محاكي كمي');
  expect(shareURL.searchParams.get('text')).not.toContain(user.email);
});

test('mobile review filters wrong unanswered and correct questions without leaking hidden key', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => {
      document.body.dataset.sharedScorecard = data.text;
    } });
  });
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', (route) =>
    json(route, {
      detail: {
        result: historyItem,
        assessmentId: 'assessment-1',
        assessmentVersion: 2,
        title: 'محاكي كمي',
        attemptNumber: 1,
        allowQuestionReview: true,
        showAnswers: false,
        showExplanations: false,
        showResultsReport: true,
        questions: [
          {
            questionId: 'q-1',
            questionVersion: 3,
            sectionId: '',
            sortOrder: 0,
            points: 1,
            type: 'mcq',
            text: '٢ + ٢ = ؟',
            imageAssetId: '',
            imageAlt: '',
            optionsEmbeddedInImage: false,
            videoUrl: '',
            difficulty: 'easy',
            options: [
              { index: 0, text: '٣', assetId: '' },
              { index: 1, text: '٤', assetId: '' },
            ],
            selectedOptionIndex: 0,
            answered: true,
            correct: false,
            markedForReview: true,
            timeSpentSeconds: 30,
          },
          {
            questionId: 'q-2',
            questionVersion: 1,
            sectionId: '',
            sortOrder: 1,
            points: 1,
            type: 'mcq',
            text: '٥ + ٥ = ؟',
            imageAssetId: '',
            imageAlt: '',
            optionsEmbeddedInImage: false,
            videoUrl: '',
            difficulty: 'easy',
            options: [
              { index: 0, text: '٩', assetId: '' },
              { index: 1, text: '١٠', assetId: '' },
            ],
            selectedOptionIndex: null,
            answered: false,
            correct: false,
            markedForReview: false,
            timeSpentSeconds: 0,
          },
        ],
        subjectResults: [
          { subjectId: 'math', subjectName: 'الرياضيات', total: 1, correct: 0, wrong: 1, unanswered: 0, score: 0 },
        ],
      },
    }),
  );

  await page.goto('/assessment-results/attempt-1');
  await expect(page.getByRole('heading', { name: 'محاكي كمي' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار' })).toBeVisible();
  await expect(page.getByText('ملخص النتيجة')).toBeVisible();
  const subjects = page.getByRole('region', { name: 'أداؤك لكل مادة' });
  await expect(subjects.getByText('تفصيل المواد غير مكتمل؛ الأسئلة المصنفة 1 من 2.')).toBeVisible();
  await expect(subjects.getByRole('progressbar', { name: 'درجة الرياضيات' })).toHaveAttribute('aria-valuenow', '0');
  const share = page.getByRole('button', { name: 'شارك نتيجتك وتحدّ أصدقاءك' });
  await share.click();
  await expect(page.locator('body')).toHaveAttribute('data-shared-scorecard', /حققت 50% في اختبار محاكي كمي/);
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: 'test-results/assessment-result-summary-' + width + '.png', fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'تحميل PDF' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  const resultSheet = page.locator('body > #assessment-result-print');
  await expect(resultSheet).toBeVisible();
  await expect(resultSheet).toContainText('محاكي كمي');
  await expect(resultSheet).toContainText('الرياضيات');
  await expect(resultSheet).not.toContainText('٢ + ٢ = ؟');
  await expect(resultSheet.locator('button')).toHaveCount(0);
  await expect(page.locator('body > :visible')).toHaveCount(1);
  const resultPdf = await page.pdf({ format: 'A4', preferCSSPageSize: true });
  expect(resultPdf.length).toBeGreaterThan(1000);
  await page.emulateMedia({ media: 'screen' });
  await expect(page.getByText('٢ + ٢ = ؟')).toHaveCount(0);
  await page.getByRole('button', { name: 'عرض التقرير الكامل' }).click();
  await expect(page.getByRole('button', { name: 'العودة للملخص البسيط' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ملخص سريع لولي الأمر أو المعلم' })).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `test-results/assessment-result-full-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'العودة للملخص البسيط' }).click();
  await expect(page.getByRole('heading', { name: 'ملخص سريع لولي الأمر أو المعلم' })).toHaveCount(0);
  await page.getByRole('button', { name: 'مراجعة الأسئلة (2)' }).click();
  await expect(share).toHaveCount(0);
  await page.getByRole('button', { name: /لوحة الأسئلة/ }).click();
  await page.getByRole('button', { name: /الأخطاء فقط/ }).click();
  await expect(page.getByText('٢ + ٢ = ؟')).toBeVisible();
  await expect(page.getByText('٥ + ٥ = ؟')).toHaveCount(0);
  await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);
  await page.getByRole('button', { name: 'إظهار الملاحظات' }).click();
  await expect(page.getByRole('region', { name: 'ملاحظات السؤال' })).toContainText('الشرح التحريري غير متاح');
  await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);

  await page.getByRole('button', { name: 'بدون إجابة' }).click();
  await expect(page.getByText('٥ + ٥ = ؟')).toBeVisible();

  await page.getByRole('button', { name: /^الصحيحة/ }).click();
  await expect(page.getByText('لا توجد أسئلة في هذا التصنيف.')).toBeVisible();
  await page.getByRole('button', { name: /^الكل/ }).click();
  await expect(page.getByText('٢ + ٢ = ؟')).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: 'test-results/assessment-result-review-' + width + '.png', fullPage: true });
  }
});

test('subject skills nest only under a measured main skill in the same subject', async ({ page }) => {
  await auth(page);
  const baseSkill = { pathId: 'path-1', subjectId: 'math', subjectName: 'الرياضيات', questionCount: 1, answeredCount: 1, answeredAccuracy: 0, correctCount: 0, mastery: 0, status: 'insufficient' };
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', route => json(route, {
    detail: {
      result: historyItem, assessmentId: 'assessment-1', assessmentVersion: 2, title: 'محاكي كمي', attemptNumber: 1,
      allowQuestionReview: false, showAnswers: false, showExplanations: false, showResultsReport: true,
      subjectResults: [
        { subjectId: 'math', subjectName: 'الرياضيات', total: 1, correct: 0, wrong: 1, unanswered: 0, score: 0 },
        { subjectId: 'science', subjectName: 'العلوم', total: 1, correct: 0, wrong: 0, unanswered: 1, score: 0 },
      ],
      skillAnalysis: { complete: true, items: [
        { ...baseSkill, skillId: 'child', skillName: 'قسمة الكسور', level: 'sub', parentSkillId: 'parent' },
        { ...baseSkill, skillId: 'parent', skillName: 'الكسور', level: 'main' },
        { ...baseSkill, skillId: 'orphan', skillName: 'تحويل الوحدات', level: 'sub', parentSkillId: 'unmeasured' },
        { ...baseSkill, skillId: 'foreign-child', skillName: 'التقريب', level: 'sub', parentSkillId: 'foreign-parent' },
        { ...baseSkill, skillId: 'historic', skillName: 'الجبر', foundationTopics: [] },
        { ...baseSkill, subjectId: 'science', subjectName: 'العلوم', skillId: 'foreign-parent', skillName: 'الحركة', level: 'main' },
      ] },
    },
  }));
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  const math = page.getByRole('region', { name: 'أداؤك في مادة الرياضيات' });
  await math.getByText('تفاصيل المهارات (5)').click();
  const children = math.getByRole('group', { name: 'المهارات الفرعية ضمن الكسور' });
  await expect(children.getByText('قسمة الكسور',{exact:true})).toBeVisible();
  await expect(children.getByRole('progressbar',{name:'قسمة الكسور'})).toHaveCount(0);
  await expect(children.getByText('أدلة محدودة',{exact:true})).toBeVisible();
  await expect(math.getByText('تحويل الوحدات',{exact:true})).toBeVisible();
  await expect(math.getByText('التقريب',{exact:true})).toBeVisible();
  await expect(math.getByText('الجبر',{exact:true})).toBeVisible();
  await expect(math.getByRole('group', { name: /^المهارات الفرعية ضمن/ })).toHaveCount(1);
  await expect(math.getByRole('progressbar', { name: 'الحركة' })).toHaveCount(0);
});

test('mock sections fold independently of subjects and question review', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', route => json(route, {
    detail: {
      result: historyItem, assessmentId: 'assessment-1', assessmentVersion: 2, title: 'محاكي كمي', attemptNumber: 1,
      allowQuestionReview: false, showAnswers: false, showExplanations: false, showResultsReport: true,
      sectionResults: [
        { sectionId: 'part-1', sectionName: 'القسم اللفظي', total: 1, correct: 0, wrong: 1, unanswered: 0, score: 0 },
        { sectionId: 'part-2', sectionName: 'القسم الكمي', total: 1, correct: 0, wrong: 0, unanswered: 1, score: 0 },
      ],
    },
  }));
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  const sections = page.getByRole('region', { name: 'تفاصيل أقسام الاختبار' });
  const toggle = sections.getByText('تفاصيل الأقسام (2)', { exact: true });
  await expect(toggle).toBeVisible();
  await expect(sections.getByRole('heading', { name: 'القسم اللفظي' })).not.toBeVisible();
  await toggle.click();
  await expect(sections.getByRole('heading', { name: 'القسم اللفظي' })).toBeVisible();
  await expect(sections.getByText('1 أسئلة · 0 صحيح · 1 خطأ · 0 دون إجابة')).toBeVisible();
  await expect(sections.getByText('1 أسئلة · 0 صحيح · 0 خطأ · 1 دون إجابة')).toBeVisible();
  await toggle.click();
  await expect(sections.getByRole('heading', { name: 'القسم اللفظي' })).not.toBeVisible();
});

test('more details opens the skill analysis with subject filters and scoped actions', async ({ page }) => {
  await auth(page);
  const base = { pathId: 'path-1', subjectId: 'math', subjectName: 'الرياضيات', questionCount: 10, answeredCount: 10, correctCount: 4, status: 'weak' };
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', route => json(route, {
    detail: {
      result: historyItem, assessmentId: 'assessment-1', assessmentVersion: 2, title: 'محاكي كمي', attemptNumber: 1,
      allowQuestionReview: false, showAnswers: false, showExplanations: false, showResultsReport: true, analysisMode: 'bank',
      skillAnalysis: { complete: true, items: [
        { ...base, skillId: 'geometry', skillName: 'الهندسة', correctCount: 8, answeredAccuracy: 80, mastery: 80, status: 'strong' },
        { ...base, skillId: 'fraction', skillName: 'الكسور', correctCount: 5, answeredAccuracy: 50, mastery: 50, status: 'average', sectionName: 'الأعداد', foundationTopics: [{ id: 'fractions', title: 'تأسيس الكسور', isLocked: false, hasLesson: true, hasPractice: true, videoLessonId: 'video-fractions' }] },
        { ...base, subjectId: 'science', subjectName: 'العلوم', skillId: 'motion', skillName: 'الحركة', correctCount: 4, answeredAccuracy: 40, mastery: 40 },
        { ...base, subjectId: 'science', subjectName: 'العلوم', skillId: 'energy', skillName: 'الطاقة', correctCount: 6, answeredAccuracy: 60, mastery: 60, status: 'average' },
        { ...base, subjectId: 'science', subjectName: 'العلوم', skillId: 'force', skillName: 'القوة', correctCount: 7, answeredAccuracy: 70, mastery: 70, status: 'average' },
      ] },
    },
  }));
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  const trigger = page.getByRole('button', { name: 'تفاصيل أكثر' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'تحليل المهارات' });
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(['الحركة', 'الكسور', 'الطاقة', 'القوة', 'الهندسة']);
  await expect(dialog.getByText('من التدريب • 5 مهارات')).toBeVisible();
  await expect(dialog.getByText('الأعداد')).toBeVisible();
  const fraction = dialog.getByRole('article').filter({ has: page.getByRole('heading', { name: 'الكسور', exact: true }) });
  await expect(fraction.getByText('متوسط', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'الرياضيات' }).click();
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveText(['الكسور', 'الهندسة']);
  await expect(dialog.getByRole('link', { name: 'فيديو' })).toHaveAttribute('href', /subject=math.*topic=fractions.*content=lessons/);
  await expect(dialog.getByRole('link', { name: 'تدريب' })).toHaveAttribute('href', /subject=math.*topic=fractions.*content=quizzes/);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(dialog.getByRole('button', { name: 'الكل' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'عرض التقرير الكامل' }).click();
  await page.getByRole('button', { name: 'عرض الكل' }).click();
  await expect(dialog.getByRole('heading', { level: 3 })).toHaveCount(5);
  await dialog.getByRole('button', { name: 'الرياضيات' }).click();
  await dialog.getByRole('link', { name: 'فيديو' }).click();
  await expect(page).toHaveURL(/\/category\/path-1\?subject=math.*topic=fractions.*content=lessons/);
  await expect(dialog).not.toBeVisible();
});

test('full report links follow-up actions to the verified foundation topic', async ({ page }) => {
  await auth(page);
  const clip = await reviewVideoFixture(page);
  await page.route('**/review-fixture.webm', route => route.fulfill({ body: clip, contentType: 'video/webm' }));
  let lessonRequests = 0;
  let allowed = true;
  await page.route('**/api/v1/learning-spaces/foundation/mapped-topic/lessons/approved-video', route => {
    lessonRequests++;
    return allowed
      ? json(route, { lesson: { id: 'approved-video', type: 'video', videoUrl: '/review-fixture.webm' } })
      : json(route, { message: 'الدرس غير متاح لهذا الحساب.' }, 403);
  });
  const skill = { pathId: 'path-1', subjectId: 'math', subjectName: 'الرياضيات', questionCount: 3, answeredCount: 3, answeredAccuracy: 0, correctCount: 0, mastery: 0, status: 'weak' };
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', route => json(route, {
    detail: {
      result: historyItem, assessmentId: 'assessment-1', assessmentVersion: 2, title: 'محاكي كمي', attemptNumber: 1,
      allowQuestionReview: false, showAnswers: false, showExplanations: false, showResultsReport: true,
      skillAnalysis: { complete: true, items: [
        { ...skill, skillId: 'fractions', skillName: 'الكسور', sectionName: 'الأعداد', foundationTopics: [{ id: 'mapped-topic', title: 'تأسيس الكسور', isLocked: false, hasLesson: true, hasPractice: true, hasSupport: true, videoLessonId: 'approved-video' }] },
        { ...skill, skillId: 'unmapped', skillName: 'النسب' },
        { ...skill, skillId: 'no-resource', skillName: 'الجبر', foundationTopics: [{ id: 'empty-support', title: 'تأسيس الجبر', isLocked: false }] },
      ] },
    },
  }));
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'عرض التقرير الكامل' }).click();
  const followUp = page.getByRole('region', { name: 'مهارات تحتاج متابعة' });
  const fraction = followUp.getByRole('article').filter({ has: page.getByRole('heading', { name: 'الكسور', exact: true }) });
  for (const [label, tab] of [['راجع الشرح', 'lessons'], ['تدريب مناسب', 'quizzes'], ['ملف داعم', 'support']]) {
    await expect(fraction.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', new RegExp(`topic=mapped-topic&content=${tab}$`));
  }
  await expect(fraction.getByText('الأعداد', { exact: true })).toBeVisible();
  await expect(fraction.getByText('شرح مرتبط', { exact: true })).toBeVisible();
  await expect(fraction.getByText('تدريب قصير', { exact: true })).toBeVisible();
  const unlinked = followUp.getByRole('article').filter({ has: page.getByRole('heading', { name: 'النسب', exact: true }) });
  await expect(unlinked.getByRole('link', { name: /راجع الشرح|تدريب مناسب|ملف داعم/ })).toHaveCount(0);
  const noResource = followUp.getByRole('article').filter({ has: page.getByRole('heading', { name: 'الجبر', exact: true }) });
  await expect(noResource.getByRole('link', { name: /راجع الشرح|تدريب مناسب|ملف داعم/ })).toHaveCount(0);
  await expect(noResource.getByRole('button', { name: 'شاهد الفيديو' })).toHaveCount(0);
  await expect(noResource.getByText('شرح مرتبط', { exact: true })).toHaveCount(0);
  await expect(noResource.getByText('تدريب قصير', { exact: true })).toHaveCount(0);
  const videoButton = fraction.getByRole('button', { name: 'شاهد الفيديو' });
  expect(lessonRequests).toBe(0);
  await videoButton.click();
  const video = page.getByRole('dialog', { name: 'شرح مهارة الكسور' });
  await expect(video).toBeVisible();
  await expect(video.locator('video')).toHaveAttribute('src', /review-fixture.webm$/);
  expect(await video.locator('video').evaluate(node => (node as HTMLVideoElement).paused)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(video).not.toBeVisible();
  await expect(videoButton).toBeFocused();
  allowed = false;
  await videoButton.click();
  await expect(fraction.getByRole('alert')).toBeVisible();
  await expect(video).not.toBeVisible();
  expect(lessonRequests).toBe(2);
});


test('legacy or unanswered skill results never produce a weakness recommendation', async ({page})=>{
  await auth(page);
  await page.route('**/api/v1/assessment-attempts/attempt-1/review',route=>json(route,{detail:{
    result:historyItem,assessmentId:'assessment-1',assessmentVersion:2,title:'نتيجة تجريبية',attemptNumber:1,
    allowQuestionReview:false,showAnswers:false,showExplanations:false,showResultsReport:true,
    skillAnalysis:{complete:true,items:[
      {pathId:'p',subjectId:'s',subjectName:'المادة',skillId:'unknown',skillName:'بيانات قديمة',questionCount:1,correctCount:0,mastery:0,status:'weak'},
      {pathId:'p',subjectId:'s',subjectName:'المادة',skillId:'untouched',skillName:'مهارة دون إجابة',questionCount:10,answeredCount:0,correctCount:0,mastery:0,status:'insufficient'}
    ]}
  }}));
  await page.goto('/assessment-results/attempt-1',{waitUntil:'domcontentloaded'});
  await expect(page.getByText('مهارات بأدلة غير كافية',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:/خطة تحسين لمهارة/})).toHaveCount(0);
  const insufficient=page.getByRole('heading',{name:'مهارات بأدلة غير كافية',exact:true}).locator('../..');
  await expect(insufficient.getByText('مهارة دون إجابة',{exact:true})).toBeVisible();
  await expect(insufficient.getByText('0 صحيحة من 0 مجاب عنها · 10 دون إجابة',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'تفاصيل أكثر'}).click();
  const dialog=page.getByRole('dialog',{name:'تحليل المهارات'});
  await expect(dialog.getByText('أدلة محدودة',{exact:true})).toHaveCount(2);
  await expect(dialog.getByText('تحتاج تدريبًا',{exact:true})).toHaveCount(0);
});

test('skill analysis never sends learners to an empty lesson or practice tab', async ({ page }) => {
  await auth(page);
  const skill = { pathId: 'path-1', subjectId: 'math', subjectName: 'الرياضيات', skillId: 'fractions', skillName: 'الكسور', questionCount: 3, answeredCount: 3, answeredAccuracy: 0, correctCount: 0, mastery: 0, status: 'weak' };
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', route => json(route, { detail: {
    result: historyItem, assessmentId: 'assessment-1', assessmentVersion: 2, title: 'محاكي كمي', attemptNumber: 1,
    allowQuestionReview: false, showAnswers: false, showExplanations: false, showResultsReport: true,
    skillAnalysis: { complete: true, items: [
      { ...skill, foundationTopics: [
        { id: 'empty-topic', title: 'موضوع بدون محتوى', isLocked: false },
        { id: 'locked-topic', title: 'موضوع مقفل', isLocked: true, hasLesson: true, hasPractice: true, videoLessonId: 'never-fetch-locked' },
        { id: 'lesson-topic', title: 'موضوع شرح', isLocked: false, hasLesson: true, videoLessonId: 'video-fractions' },
        { id: 'practice-topic', title: 'موضوع تدريب', isLocked: false, hasPractice: true },
      ] },
      { ...skill, skillId: 'locked-only', skillName: 'مهارة مقفلة', foundationTopics: [{ id: 'only-locked-topic', title: 'شرح مقفل', isLocked: true, hasLesson: true, hasPractice: true, videoLessonId: 'never-fetch-locked' }] },
    ] },
  } }));
  let lockedRequests = 0;
  await page.route('**/never-fetch-locked', route => { lockedRequests++; return json(route, {}, 403); });
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'تفاصيل أكثر' }).click();
  const dialog = page.getByRole('dialog', { name: 'تحليل المهارات' });
  const unlockedSkill = dialog.getByRole('article').filter({ has: page.getByRole('heading', { name: 'الكسور', exact: true }) });
  await expect(unlockedSkill.getByRole('link', { name: 'فيديو' })).toHaveAttribute('href', /topic=lesson-topic&content=lessons$/);
  await expect(unlockedSkill.getByRole('link', { name: 'تدريب' })).toHaveAttribute('href', /topic=practice-topic&content=quizzes$/);
  const lockedSkill = dialog.getByRole('article').filter({ has: page.getByRole('heading', { name: 'مهارة مقفلة', exact: true }) });
  await expect(lockedSkill.getByRole('link', { name: /شرح.*🔒/ })).toHaveAttribute('href', /topic=only-locked-topic&content=lessons$/);
  await page.keyboard.press('Escape');
  const plan = page.getByRole('heading', { name: 'مسار ما بعد الاختبار' }).locator('..');
  await expect(plan.getByRole('link', { name: /فتح الشرح/ })).toHaveAttribute('href', /topic=lesson-topic&content=lessons$/);
  await expect(plan.getByRole('link', { name: /بدء التدريب/ })).toHaveAttribute('href', /topic=practice-topic&content=quizzes$/);
  await expect(page.locator('a[href*="topic=empty-topic"]')).toHaveCount(0);
  await expect(page.locator('a[href*="topic=lesson-topic&content=quizzes"]')).toHaveCount(0);
  await expect(page.locator('a[href*="topic=practice-topic&content=lessons"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'عرض التقرير الكامل' }).click();
  const lockedFollowUp = page.getByRole('region', { name: 'مهارات تحتاج متابعة' }).getByRole('article').filter({ has: page.getByRole('heading', { name: 'مهارة مقفلة', exact: true }) });
  await expect(lockedFollowUp.getByRole('button', { name: 'شاهد الفيديو' })).toHaveCount(0);
  await expect(lockedFollowUp.getByRole('link', { name: /راجع الشرح.*🔒/ })).toBeVisible();
  expect(lockedRequests).toBe(0);
});
