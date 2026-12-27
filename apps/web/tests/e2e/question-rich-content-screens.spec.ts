import { expect, test, type Locator, type Page, type Route, type TestInfo } from '@playwright/test';

type Direction = 'ltr' | 'rtl';
type Theme = 'light' | 'dark';
const DIRECTIONS: Direction[] = ['ltr', 'rtl'];
const WIDTHS = [390, 820, 1440] as const;
const THEMES: Theme[] = ['light', 'dark'];
const RTL_MATH = '.almeaa-rtl-math, .almeaa-rtl-math-block';

const student = {
  id: 'pr1-student', email: 'student@example.invalid', name: 'طالب', status: 'active',
  avatarUrl: '', emailVerified: true, role: 'student', roles: ['student'],
};
const admin = {
  id: 'pr1-admin', email: 'admin@example.invalid', name: 'مدير المنصة', status: 'active',
  avatarUrl: '', emailVerified: true, role: 'admin', roles: ['admin'],
};
const result = {
  attemptId: 'attempt-1', score: 100, totalQuestions: 1, correctAnswers: 1, wrongAnswers: 0,
  unanswered: 0, passed: true, timeSpentSeconds: 1, finalizedAt: '2026-12-20T00:00:00Z',
};
const taxonomyCore = {
  paths: [{ id: 'path-1', name: 'القدرات', code: 'QDR', sortOrder: 1 }],
  subjects: [{ id: 'subject-1', pathId: 'path-1', name: 'الكمي', code: 'QNT', sortOrder: 1 }],
};
const taxonomyFull = {
  ...taxonomyCore,
  skills: [
    { id: 'skill-main', subjectId: 'subject-1', code: 'NUM', name: 'الأعداد', description: '', kind: 'main', sortOrder: 1 },
    { id: 'skill-sub', subjectId: 'subject-1', parentSkillId: 'skill-main', code: 'NUM-1', name: 'النسب', description: '', kind: 'sub', sortOrder: 1 },
  ],
};
// Path presentation is authoritative: tahsili is LTR/A-D, qudurat is RTL/Arabic.
// The bank fixture must switch path with direction instead of forcing LTR inside QDR.
function taxonomyFullFor(direction: Direction) {
  return {
    ...taxonomyFull,
    paths: [{ id: 'path-1', name: direction === 'ltr' ? 'التحصيلي' : 'القدرات', code: direction === 'ltr' ? 'TAH' : 'QDR', sortOrder: 1 }],
    subjects: [{ id: 'subject-1', pathId: 'path-1', name: direction === 'ltr' ? 'الرياضيات' : 'الكمي', code: direction === 'ltr' ? 'MATH' : 'QNT', sortOrder: 1 }],
  };
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
function presentation(direction: Direction) {
  return {
    questionNumber: '7', showQuestionNumber: true, showOptionLabels: true, showOptionText: true,
    optionLabelStyle: direction === 'rtl' ? 'arabic' : 'latin', mathDirection: direction,
  };
}
function mathQuestion(direction: Direction) {
  return {
    id: 'q1', version: 1, sectionId: '', sortOrder: 0, points: 1, type: 'mcq',
    text: 'احسب $x^2 + \\frac{1}{2} + \\sqrt{4}$',
    passage: 'اقرأ القطعة: $x^2$',
    imageAssetId: '', imageUrl: '', imageAlt: '', optionsEmbeddedInImage: false,
    learnerPresentation: presentation(direction),
    options: [{ index: 0, text: '$\\sqrt{9}$', assetId: '' }, { index: 1, text: 'خيار ب', assetId: '' }],
    explanation: 'الشرح $y^2$', hint: 'تلميح $x$', solvingStrategy: '\\[z^2\\]',
  };
}
function reviewQuestion(direction: Direction) {
  return {
    ...mathQuestion(direction), questionId: 'q1', questionVersion: 1, selectedOptionIndex: 0,
    correctOptionIndex: 0, answered: true, correct: true, markedForReview: false, timeSpentSeconds: 1,
  };
}
function reviewDetail(direction: Direction) {
  return { detail: {
    result, assessmentId: 'a1', assessmentVersion: 1, title: 'اختبار', attemptNumber: 1,
    allowQuestionReview: true, showAnswers: true, showExplanations: true, showResultsReport: true,
    questions: [reviewQuestion(direction)],
  } };
}
function reviewCard() {
  return {
    cardId: 'card-pr1', questionId: 'q1', questionVersion: 1, pathId: 'path-1', subjectId: 'subject-1',
    reviewType: 'saved_review', savedForReview: true, savedAt: '2026-12-20T00:00:00Z', hasMistake: false,
    nextReviewAt: '2026-12-20T00:00:00Z', skillIds: ['skill-main'], updatedAt: '2026-12-20T00:00:00Z',
  };
}
function libraryQuestion(direction: Direction) {
  const q = mathQuestion(direction);
  return {
    id: 'q1', version: 1, type: 'mcq', text: q.text, passage: q.passage,
    imageAssetId: '', imageAlt: '', optionsEmbeddedInImage: false, videoUrl: '', difficulty: 'easy',
    options: q.options, correctOptionIndex: 0, explanation: q.explanation, hint: q.hint,
    solvingStrategy: q.solvingStrategy, learnerPresentation: q.learnerPresentation,
  };
}
function practiceQuestion(direction: Direction) {
  const q = libraryQuestion(direction);
  return {
    id: q.id, version: q.version, type: q.type, text: q.text, passage: q.passage,
    imageAssetId: q.imageAssetId, imageAlt: q.imageAlt, optionsEmbeddedInImage: q.optionsEmbeddedInImage,
    videoUrl: q.videoUrl, difficulty: q.difficulty, options: q.options, learnerPresentation: q.learnerPresentation,
  };
}
function bankSummary(direction: Direction) {
  return {
    id: 'question-1', questionCode: 'Q-PR1', currentVersion: 1, workflowStatus: 'approved', ownerType: 'platform',
    ownerId: '', pathId: 'path-1', subjectId: 'subject-1', assignedTeacherId: '', type: 'mcq', difficulty: 'medium',
    examType: '', source: 'manual', year: null, hasImage: false, hasVideo: false, hasExplanation: true,
    text: mathQuestion(direction).text, mainSkillId: 'skill-main', skillIds: ['skill-main', 'skill-sub'],
    updatedAt: '2026-12-20T00:00:00Z', learnerPresentation: presentation(direction),
  };
}
function bankDetail(direction: Direction) {
  return {
    ...bankSummary(direction), approvedBy: '', approvedAt: null, reviewerNotes: '', revenueSharePercentage: null,
    version: {
      version: 1, type: 'mcq', text: mathQuestion(direction).text, imageAssetId: '', imageAlt: '',
      optionsEmbeddedInImage: false, correctOptionIndex: 0, explanation: mathQuestion(direction).explanation,
      hint: mathQuestion(direction).hint, solvingStrategy: mathQuestion(direction).solvingStrategy, videoUrl: '',
      sourceMeta: { learnerPresentation: presentation(direction), passage: mathQuestion(direction).passage },
      aiContext: {}, voiceExplanation: {}, difficulty: 'medium', examType: '', source: 'manual', year: null, revisionNote: '',
    },
    options: mathQuestion(direction).options, skillLinks: [{ skillId: 'skill-main', relationType: 'main' }, { skillId: 'skill-sub', relationType: 'sub' }],
  };
}

async function authStudent(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user: student }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf' }));
}
async function authAdmin(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user: admin }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf' }));
}
async function mockStudentBase(page: Page) {
  await authStudent(page);
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', (route) => json(route, taxonomyCore));
  await page.route('**/api/v1/mastery/progress?**', (route) => json(route, { items: [], page: 1, limit: 8, hasMore: false }));
  await page.route('**/api/v1/mastery/next-action?**', (route) => json(route, { item: null }));
  await page.route('**/api/v1/mastery/readiness?**', (route) => json(route, { readiness: null }));
  await page.route('**/api/v1/mastery/goals?**', (route) => json(route, { items: [], page: 1, limit: 20, hasMore: false }));
}

async function openForTheme(page: Page, path: string, theme: Theme) {
  await page.evaluate((dark) => {
    try { window.localStorage.setItem('almeaa_theme', dark ? 'dark' : 'light'); } catch {}
    document.documentElement.classList.toggle('dark', dark);
  }, theme === 'dark');
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  if (theme === 'dark') await page.evaluate(() => document.documentElement.classList.add('dark'));
}
async function expectNoOverflow(page: Page, width: number) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}
async function expectDirectionalMath(scope: Locator, direction: Direction) {
  if (direction === 'ltr') {
    await expect(scope.locator('.katex').first()).toBeVisible();
    await expect(scope.locator('mfrac').first()).toBeAttached();
    await expect(scope.locator('msup').first()).toBeAttached();
    await expect(scope.locator(RTL_MATH)).toHaveCount(0);
  } else {
    const root = scope.locator(RTL_MATH).first();
    await expect(root).toBeVisible();
    await expect(root).toHaveAttribute('dir', 'rtl');
    await expect(scope.locator('.almeaa-rtl-sqrt-svg').first()).toBeVisible();
    await expect(scope.locator('.almeaa-rtl-frac').first()).toBeVisible();
    await expect(scope.locator('.almeaa-rtl-scripts').first()).toBeVisible();
    await expect(scope.locator('.katex')).toHaveCount(0);
  }
}
async function expectOptionLabels(scope: Locator, direction: Direction) {
  for (const label of direction === 'ltr' ? ['A', 'B'] : ['أ', 'ب']) {
    await expect(scope.getByText(label, { exact: true }).first()).toBeVisible();
  }
}
async function snap(page: Page, testInfo: TestInfo, screen: string, direction: Direction, width: number, theme: Theme) {
  await page.screenshot({
    path: testInfo.outputPath(screen + '-' + direction + '-' + theme + '-' + width + '.png'),
    fullPage: true,
  });
}

test.describe.configure({ timeout: 300_000 });

test('attempt screen honors mathDirection, labels, viewports and theme', async ({ page }, testInfo) => {
  await authStudent(page);
  let direction: Direction = 'ltr';
  await page.route('**/api/v1/assessments/a1/attempts', (route) => json(route, { attempt: {
    id: 'attempt-1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1, status: 'in_progress',
    title: 'اختبار', startedAt: new Date().toISOString(), expiresAt: null, showProgressBar: true,
    allowQuestionReview: true, questions: [mathQuestion(direction)], answers: [],
  } }));
  await page.goto('/assessments/a1/start', { waitUntil: 'domcontentloaded' });
  for (const nextDirection of DIRECTIONS) {
    direction = nextDirection;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 915 });
      for (const theme of THEMES) {
        await openForTheme(page, '/assessments/a1/start', theme);
        await expect(page.locator('h2').first()).toBeVisible();
        await expectDirectionalMath(page.locator('main'), direction);
        await expectOptionLabels(page.locator('main'), direction);
        await expectNoOverflow(page, width);
        await snap(page, testInfo, 'attempt', direction, width, theme);
      }
    }
  }
});

test('result review screen honors mathDirection, labels, viewports and theme', async ({ page }, testInfo) => {
  await authStudent(page);
  let direction: Direction = 'ltr';
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', (route) => json(route, reviewDetail(direction)));
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  for (const nextDirection of DIRECTIONS) {
    direction = nextDirection;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 915 });
      for (const theme of THEMES) {
        await openForTheme(page, '/assessment-results/attempt-1', theme);
        await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
        const review = page.getByRole('region', { name: 'السؤال الحالي' });
        await expect(review).toBeVisible();
        await expectDirectionalMath(review, direction);
        await expectOptionLabels(review, direction);
        const notes = page.getByRole('button', { name: 'إظهار الملاحظات' });
        if (await notes.count()) await notes.first().click();
        await expect(page.getByText('الشرح:').first()).toBeVisible();
        await expectDirectionalMath(review, direction);
        await expectNoOverflow(page, width);
        await snap(page, testInfo, 'review', direction, width, theme);
      }
    }
  }
});

test('review library screen honors passage, mathDirection, labels, viewports and theme', async ({ page }, testInfo) => {
  await mockStudentBase(page);
  let direction: Direction = 'ltr';
  await page.route('**/api/v1/review/library?**', (route) => json(route, {
    items: [{ card: reviewCard(), question: libraryQuestion(direction) }], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/dashboard?pathId=path-1&subjectId=subject-1&tab=review&mode=saved', { waitUntil: 'domcontentloaded' });
  for (const nextDirection of DIRECTIONS) {
    direction = nextDirection;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 915 });
      for (const theme of THEMES) {
        await openForTheme(page, '/dashboard?pathId=path-1&subjectId=subject-1&tab=review&mode=saved', theme);
        const article = page.locator('article').first();
        await expect(article).toBeVisible();
        await expect(article).toContainText('اقرأ القطعة');
        await expectDirectionalMath(article, direction);
        await expectOptionLabels(article, direction);
        await page.getByRole('button', { name: 'إظهار الحل' }).click();
        await expect(article.getByText('الشرح:').first()).toBeVisible();
        await expectDirectionalMath(article, direction);
        await expectNoOverflow(page, width);
        await snap(page, testInfo, 'review-library', direction, width, theme);
      }
    }
  }
});

test('review practice screen honors passage, answers, mathDirection, labels, viewports and theme', async ({ page }, testInfo) => {
  await mockStudentBase(page);
  let direction: Direction = 'ltr';
  await page.route('**/api/v1/review/practice?**', (route) => json(route, {
    items: [{ card: { ...reviewCard(), reviewType: 'error_recovery', savedForReview: false, hasMistake: true }, question: practiceQuestion(direction) }],
    page: 1, limit: 20, hasMore: false,
  }));
  await page.route('**/api/v1/review/cards/card-pr1/answer', (route) => json(route, { result: {
    submissionId: 'sub-1', cardId: 'card-pr1', questionId: 'q1', questionVersion: 1,
    selectedOptionIndex: 1, correct: false, evidenceType: 'remediation', quality: 2,
    correctOptionIndex: 0, explanation: 'الشرح $y^2$', hint: 'تلميح $x$', solvingStrategy: '\\[z^2\\]',
    reviewTypeAfter: 'error_recovery', nextReviewAt: '2026-12-21T00:00:00Z',
  } }));
  await page.goto('/review/practice?pathId=path-1&subjectId=subject-1&tab=mistakes', { waitUntil: 'domcontentloaded' });
  for (const nextDirection of DIRECTIONS) {
    direction = nextDirection;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 915 });
      for (const theme of THEMES) {
        await openForTheme(page, '/review/practice?pathId=path-1&subjectId=subject-1&tab=mistakes', theme);
        const main = page.locator('main');
        await expect(main.getByRole('heading').first()).toBeVisible();
        await expect(main).toContainText('اقرأ القطعة');
        await expectDirectionalMath(main, direction);
        await expectOptionLabels(main, direction);
        await page.getByRole('button', { name: /خيار ب/ }).click();
        await page.getByRole('button', { name: 'تحقق وسجّل المراجعة' }).click();
        await expect(main.getByText('إجابة غير صحيحة').first()).toBeVisible();
        await expect(main.getByText('طريقة الحل:').first()).toBeVisible();
        await expectDirectionalMath(main, direction);
        await expectNoOverflow(page, width);
        await snap(page, testInfo, 'review-practice', direction, width, theme);
      }
    }
  }
});

test('public barcode screen honors mathDirection, labels, viewports and theme', async ({ page }, testInfo) => {
  let direction: Direction = 'ltr';
  await page.route('**/api/v1/public-assessments/*/start', (route) => json(route, { attempt: {
    id: 'public-1', title: 'اختبار', attemptNumber: 1, status: 'in_progress',
    questions: [mathQuestion(direction)], optionLayout: 'auto',
  } }, 201));
  await page.goto('/barcode-test/pr1code', { waitUntil: 'domcontentloaded' });
  for (const nextDirection of DIRECTIONS) {
    direction = nextDirection;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 915 });
      for (const theme of THEMES) {
        await openForTheme(page, '/barcode-test/pr1code', theme);
        const article = page.locator('article').first();
        await expect(article).toBeVisible();
        await expect(article).toContainText('اقرأ القطعة');
        await expectDirectionalMath(article, direction);
        await expectOptionLabels(article, direction);
        await expectNoOverflow(page, width);
        await snap(page, testInfo, 'public-barcode', direction, width, theme);
      }
    }
  }
});

test('question bank table and review modal honor mathDirection, labels, viewports and theme', async ({ page }, testInfo) => {
  await authAdmin(page);
  let direction: Direction = 'ltr';
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', (route) => json(route, taxonomyFullFor(direction)));
  await page.route('**/api/v1/questions/coverage?**', (route) => json(route, {
    questionsTotal: 1, approved: 1, pendingReview: 0, unlinked: 0, mainSkillCoverage: 1, subSkillCoverage: 1,
    skills: [{ skillId: 'skill-main', relationType: 'main', questionCount: 1 }, { skillId: 'skill-sub', relationType: 'sub', questionCount: 1 }], skillPage: 1, skillLimit: 50, skillsHasMore: false,
  }));
  await page.route('**/api/v1/questions?**', (route) => {
    const includeOptions = new URL(route.request().url()).searchParams.get('includeOptions') === 'true';
    return json(route, { items: [{ ...bankSummary(direction), ...(includeOptions ? { options: mathQuestion(direction).options } : {}) }], page: 1, limit: 50, hasMore: false });
  });
  await page.route('**/api/v1/questions/question-1/staff', (route) => json(route, { question: bankDetail(direction) }));
  await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
  for (const nextDirection of DIRECTIONS) {
    direction = nextDirection;
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 915 });
      for (const theme of THEMES) {
        await openForTheme(page, '/admin-dashboard/questions', theme);
        const row = page.locator('tbody tr').filter({ hasText: 'Q-PR1' }).first();
        await expect(row).toBeVisible();
        await expect(row.locator('.katex, .almeaa-rtl-math, .almeaa-rtl-math-block').first()).toBeVisible();
        await expectDirectionalMath(row, direction);
        await expectOptionLabels(row, direction);
        await expectNoOverflow(page, width);
        await snap(page, testInfo, 'question-bank-table', direction, width, theme);
        await page.getByRole('button', { name: 'فتح', exact: true }).first().click();
        const modal = page.getByRole('heading', { name: 'مراجعة وتعديل عرض السؤال' }).locator('xpath=ancestor::article');
        await expect(modal).toBeVisible();
        await expectDirectionalMath(modal, direction);
        await expectOptionLabels(modal, direction);
        await snap(page, testInfo, 'question-review-modal', direction, width, theme);
      }
    }
  }
});

test('existing staff review edits hint and AI context in one guarded revision without altering the question', async ({ page }, testInfo) => {
  test.setTimeout(35_000);
  await authAdmin(page);
  let current = bankDetail('rtl');
  current = {
    ...current,
    options: Array.from({ length: 6 }, (_, index) => ({ index, text: `خيار ${index + 1}`, assetId: index === 5 ? 'retained-choice-art' : '' })),
    version: {
      ...current.version,
      imageAssetId: 'retained-stem-art',
      aiContext: { visualDescription: 'وصف قديم', concepts: ['مفهوم قديم'], mathExpressions: [{ latex: 'x^2', spokenArabic: 'س تربيع', provenance: 'retained' }], optionTexts: ['أ', 'ب'], extra: { preserve: true } },
      voiceExplanation: { notes: 'لا يغير محرر السياق هذه الملاحظة' },
    },
  };
  const before = structuredClone(current);
  const posts: unknown[] = [];
  let workflowCalls = 0;
  await page.route('**/api/v1/taxonomy/bootstrap?**', (route) => json(route, taxonomyFull));
  await page.route('**/api/v1/questions/coverage?**', (route) => json(route, { questionsTotal: 1, approved: 1, pendingReview: 0, unlinked: 0, mainSkillCoverage: 1, subSkillCoverage: 1, skills: [], skillPage: 1, skillLimit: 50, skillsHasMore: false }));
  await page.route('**/api/v1/questions?**', (route) => json(route, { items: [{ ...bankSummary('rtl'), options: current.options, currentVersion: current.currentVersion, workflowStatus: current.workflowStatus }], page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/questions/question-1/staff', (route) => json(route, { question: current }));
  await page.route('**/api/v1/questions/question-1/workflow', (route) => { workflowCalls += 1; return json(route, {}, 500); });
  await page.route('**/api/v1/questions/question-1/versions', (route) => {
    const body = route.request().postDataJSON();
    posts.push(body);
    if (body.expectedCurrentVersion !== current.currentVersion) return json(route, { message: 'Conflict' }, 409);
    current = { ...current, currentVersion: 2, workflowStatus: 'pending_review', version: { ...body.version, version: 2 }, options: before.options };
    return json(route, { question: current });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'فتح', exact: true }).first().click();
  await page.getByRole('button', { name: 'تعديل نص السؤال والمعادلات والخيارات', exact: true }).click();
  const hint = page.getByLabel('تعديل تلميح السؤال', { exact: true });
  await expect(hint).toHaveValue(before.version.hint);
  await hint.fill('تلميح مراجع من كتاب التأسيس');
  await page.getByText('سياق الذكاء الاصطناعي', { exact: true }).click();
  const focus = page.getByRole('textbox', { name: 'وصف الرسم أو الشكل', exact: true });
  await focus.fill('اطّلع على القيم في الصف العلوي من الجدول');
  await page.getByRole('textbox', { name: 'المفاهيم المرتبطة (عنصر في كل سطر)', exact: true }).fill('الكثافة\nالكتلة');
  await page.getByRole('textbox', { name: 'قراءة المعادلة بالعربية 1', exact: true }).fill('مربع العدد س');
  await page.getByRole('textbox', { name: 'البيانات اللازمة للحل (عنصر في كل سطر)', exact: true }).fill('الحجم بالمليلتر');
  await focus.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('hint-ai-editor-1440.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await focus.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('hint-ai-editor-390.png') });
  await page.getByRole('button', { name: 'حفظ التعديل كإصدار جديد' }).click();
  await expect.poll(() => posts.length).toBe(1);
  const { version: _version, ...beforeVersion } = before.version;
  expect(posts[0]).toEqual({ expectedCurrentVersion: 1, version: {
    ...beforeVersion,
    pathId: current.pathId, subjectId: current.subjectId, skillLinks: current.skillLinks,
    hint: 'تلميح مراجع من كتاب التأسيس',
    aiContext: { ...before.version.aiContext, visualDescription: 'اطّلع على القيم في الصف العلوي من الجدول',
      concepts: ['الكثافة', 'الكتلة'], requiredData: ['الحجم بالمليلتر'],
      mathExpressions: [{ latex: 'x^2', spokenArabic: 'مربع العدد س', provenance: 'retained' }] },
    options: before.options.map(({ text, assetId }) => ({ text, assetId })),
    revisionNote: 'تعديل محتوى السؤال أو التلميح أو سياق الذكاء الاصطناعي',
  } });
  expect(workflowCalls).toBe(0);
  await page.getByRole('button', { name: 'تعديل نص السؤال والمعادلات والخيارات', exact: true }).click();
  await expect(hint).toHaveValue('تلميح مراجع من كتاب التأسيس');
});

test('existing staff review stops on a stale hint and AI-context append', async ({ page }) => {
  test.setTimeout(35_000);
  await authAdmin(page);
  const detail = bankDetail('rtl');
  let posts = 0;
  await page.route('**/api/v1/taxonomy/bootstrap?**', (route) => json(route, taxonomyFull));
  await page.route('**/api/v1/questions/coverage?**', (route) => json(route, { questionsTotal: 1, approved: 1, pendingReview: 0, unlinked: 0, mainSkillCoverage: 1, subSkillCoverage: 1, skills: [], skillPage: 1, skillLimit: 50, skillsHasMore: false }));
  await page.route('**/api/v1/questions?**', (route) => json(route, { items: [{ ...bankSummary('rtl'), options: detail.options }], page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/questions/question-1/staff', (route) => json(route, { question: detail }));
  await page.route('**/api/v1/questions/question-1/versions', (route) => { posts += 1; return json(route, { message: 'Conflict' }, 409); });
  await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'فتح', exact: true }).first().click();
  await page.getByRole('button', { name: 'تعديل نص السؤال والمعادلات والخيارات', exact: true }).click();
  await page.getByLabel('تعديل تلميح السؤال', { exact: true }).fill('محاولة على نسخة قديمة');
  const save = page.getByRole('button', { name: 'حفظ التعديل كإصدار جديد' });
  await save.click();
  await expect(page.getByRole('alert').filter({ hasText: 'تغيّر إصدار السؤال أو حالته.' })).toHaveText('تغيّر إصدار السؤال أو حالته. أغلق المعاينة وافتح السؤال من جديد قبل الحفظ.');
  await expect(save).toBeDisabled();
  expect(posts).toBe(1);
});

test('saved library and practice keep dual artwork labeled and make zoom independent of selection', async ({ page }) => {
  test.setTimeout(60_000);
  await mockStudentBase(page);
  const diagram = (y: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70" viewBox="0 0 120 70"><path d="M8 61h104M12 64V6" fill="none" stroke="#64748b"/><path d="M14 56L106 ${y}" fill="none" stroke="#4f46e5" stroke-width="3"/></svg>`)}`;
  const question = {
    ...libraryQuestion('ltr'), text: 'مثال تجريبي: أي رسم يطابق الحركة المعطاة؟', passage: '',
    imageAssetId: diagram(48), imageAlt: 'الرسم المعطى في السؤال',
    options: ['أسرع', 'أبطأ', 'ثابت', 'يتراجع'].map((text, index) => ({ index, text, assetId: diagram(9 + 13 * index) })),
  };
  const response = { items: [{ card: reviewCard(), question }], page: 1, limit: 20, hasMore: false };
  await page.route('**/api/v1/review/library?**', route => json(route, response));
  await page.route('**/api/v1/review/practice?**', route => json(route, response));

  for (const [name, url] of [
    ['library', '/dashboard?pathId=path-1&subjectId=subject-1&tab=review&mode=saved'],
    ['practice', '/review/practice?pathId=path-1&subjectId=subject-1&tab=saved'],
  ]) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const grid = page.getByRole('group', { name: 'الاختيارات', exact: true });
    const card = grid.locator('xpath=..');
    const given = card.getByRole('img', { name: 'الرسم المعطى في السؤال', exact: true });
    const candidates = grid.getByRole('img');
    await expect(given).toHaveCount(1);
    await expect(candidates).toHaveCount(4);
    await expect(card.locator('.learner-choices-heading')).toHaveText('الاختيارات');
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : width === 820 ? 1180 : 900 });
      await grid.scrollIntoViewIfNeeded();
      await expect.poll(() => candidates.evaluateAll(images => images.every(image => (image as HTMLImageElement).naturalWidth === 120))).toBe(true);
      const givenBox = (await given.boundingBox())!;
      const options = await candidates.evaluateAll(images => images.map(node => {
        const { width, height, y } = node.getBoundingClientRect();
        return { width, height, y, label: (node as HTMLImageElement).alt };
      }));
      expect(options.map(option => option.label)).toEqual(['A', 'B', 'C', 'D'].map(label => `صورة الخيار ${label}`));
      for (const option of options) {
        expect(option.width).toBeLessThan(givenBox.width);
        expect(option.height).toBeGreaterThan(60);
        expect(option.y).toBeGreaterThan(givenBox.y + givenBox.height);
      }
      await candidates.first().focus();
      await page.keyboard.press('Enter');
      const zoom = page.getByRole('dialog', { name: 'تكبير صورة السؤال' });
      await expect(zoom).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(zoom).toHaveCount(0);
      if (name === 'practice') await expect(grid.getByRole('button', { pressed: true })).toHaveCount(0);
      if (process.env.PREPARED_CHOICE_GRID_PROOF) {
        await card.screenshot({ path: `${process.env.PREPARED_CHOICE_GRID_PROOF}/saved-${name}-dual-art-${width}.png`, animations: 'disabled' });
      }
    }
  }
});

test('staff repairs legacy plain textual AI context with explicit warning and canonical save', async ({ page }) => {
  test.setTimeout(60000);
  await authAdmin(page);
  const detail = bankDetail('rtl');
  const legacy = '  سياق قديم لشرح الرسم  ';
  let current = { ...detail, version: { ...detail.version, aiContext: legacy } };
  const posts: unknown[] = [];
  await page.route('**/api/v1/taxonomy/bootstrap?**', route => json(route,taxonomyFull));
  await page.route('**/api/v1/questions/coverage?**', route => json(route,{questionsTotal:1,approved:1,pendingReview:0,unlinked:0,mainSkillCoverage:1,subSkillCoverage:1,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions?**', route => json(route,{items:[{...bankSummary('rtl'),options:current.options}],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/question-1/staff',route=>json(route,{question:current}));
  await page.route('**/api/v1/questions/duplicate-stem-preflight', route => json(route, { warnings: [] }));
  await page.route('**/api/v1/questions/question-1/versions',route=>{
    const body=route.request().postDataJSON();posts.push(body);
    current={...current,currentVersion:2,workflowStatus:'pending_review',version:{...body.version,version:2}};
    return json(route,{question:current});
  });
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'فتح',exact:true}).first().click();
  await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات',exact:true}).click();
  await expect(page.getByText(/سياق نصي قديم/)).toBeVisible();
  const save = page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'});
  const accept = page.getByRole('checkbox',{name:/أوافق على تحويل النص/});
  await expect(page.getByTestId('legacy-ai-context-preview')).toHaveJSProperty('textContent',legacy);
  await expect(save).toBeDisabled();
  await page.getByRole('textbox',{name:'تعديل نص السؤال',exact:true}).fill('unrelated edit');
  await expect(save).toBeDisabled();
  expect(posts).toHaveLength(0);
  await accept.check();
  await expect(save).toBeEnabled();
  await page.getByRole('button',{name:'إغلاق محرر نص السؤال والمعادلات'}).click();
  await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات',exact:true}).click();
  await expect(save).toBeDisabled();
  await expect(accept).not.toBeChecked();
  await accept.check();
  await page.getByText('سياق الذكاء الاصطناعي',{exact:true}).click();
  await expect(page.getByRole('textbox',{name:'النص المقروء للسؤال',exact:true})).toHaveValue(legacy);
  await page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'}).click();
  await expect.poll(()=>posts.length).toBe(1);
  expect((posts[0] as {version:{aiContext:unknown}}).version.aiContext).toEqual({readableText:legacy});
  for (const raw of [' {"private":"secret"}', '["secret"]', '"secret"', '```json\n{"private":"secret"}\n```', 'prefix {"private":"secret"}']) {
    current = {...current, version:{...current.version, aiContext:raw}};
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'فتح',exact:true}).first().click();
    await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات',exact:true}).click();
    await expect(save).toBeDisabled();
    await expect(accept).toHaveCount(0);
    await expect(page.getByText(/تعذر قراءة سياق الذكاء الاصطناعي الحالي بأمان/)).toBeVisible();
    expect(posts).toHaveLength(1);
  }
});
