import { expect, test, type Page, type Route } from '@playwright/test';
import { PNG } from 'pngjs';

const teacher = {
  id: 'teacher-1', email: 'teacher@example.com', name: 'معلم الرياضيات',
  status: 'active', avatarUrl: '', emailVerified: true, role: 'teacher', roles: ['teacher'],
};
const schools = [
  { schoolId: 'school-a', schoolName: 'مدرسة ألف', source: 'membership', assignments: [
    { assignmentId: 'assign-a', classId: 'class-a', className: 'الأول ألف', subjectId: 'math-a', subjectName: 'القدرات الكمية', studentCount: 11 },
  ] },
  { schoolId: 'school-b', schoolName: 'مدرسة باء', source: 'membership', assignments: [
    { assignmentId: 'assign-b', classId: 'class-b', className: 'الثاني باء', subjectId: 'math-b', studentCount: 23 },
  ] },
];

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
async function auth(page: Page, user: typeof teacher | null = teacher) {
  await page.route('**/api/v1/auth/me', route => json(route, { user }));
}

test('teacher keeps the selected authorized school and original overview on back/reload at 390, 820, 1440', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true }, schools,
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/school-teacher-dashboard?schoolId=school-b');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();
  await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-b');
  await expect(page.getByRole('heading',{name:'فصولي المسندة وجدول الحصص'}).locator('xpath=../..').getByText('الثاني باء',{exact:true})).toBeVisible();
  await expect(page.getByText('الأول ألف')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'تنقل لوحة معلم المدرسة' })).toContainText('التعلم والجاهزية');
  await expect(page.getByRole('navigation', { name: 'تنقل لوحة معلم المدرسة' })).toContainText('اختباراتي وتكليفاتي');
  await expect(page.getByRole('link', { name: 'بدء حصة ذكية لهذا الفصل' })).toHaveAttribute('href', /schoolId=school-b.*assignmentId=assign-b/);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/teacher-school-b-390.png', fullPage: true });

  await page.getByLabel('المدرسة الحالية').selectOption('school-a');
  await expect(page).toHaveURL(/schoolId=school-a/);
  await expect(page.getByRole('heading',{name:'فصولي المسندة وجدول الحصص'}).locator('xpath=../..').getByText('الأول ألف',{exact:true})).toBeVisible();
  await expect(page.getByText('الثاني باء')).toHaveCount(0);
  await page.setViewportSize({ width: 820, height: 900 });
  await page.reload();
  await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-a');
  await expect(page.getByRole('heading',{name:'فصولي المسندة وجدول الحصص'}).locator('xpath=../..').getByText('الأول ألف',{exact:true})).toBeVisible();
  await page.screenshot({ path: 'test-results/teacher-school-a-820.png', fullPage: true });

  await page.goBack();
  await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-b');
  await expect(page.getByRole('heading',{name:'فصولي المسندة وجدول الحصص'}).locator('xpath=../..').getByText('الثاني باء',{exact:true})).toBeVisible();
  await expect(page.getByText('الأول ألف')).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/teacher-school-b-1440.png', fullPage: true });
});

test('teacher workspace fails closed, retries the same school, and never falls back to an unassigned school', async ({ page }) => {
  await auth(page);
  let unavailable = true;
  await page.route('**/api/v1/schools/teacher-workspace', route =>
    unavailable ? json(route, { message: 'الخدمة غير متاحة' }, 503) : json(route, {
      personas: { platformTrainer: false, schoolTeacher: true }, schools: [schools[0]],
    }));
  await page.goto('/school-teacher-dashboard?schoolId=school-b');
  await expect(page.getByRole('alert')).toContainText('الخدمة غير متاحة');
  await expect(page.getByText('الأول ألف')).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('المدرسة المحددة لم تعد ضمن تكليفاتك')).toBeVisible();
  await expect(page.getByText('الأول ألف')).toHaveCount(0);
  await expect(page.getByText('الثاني باء')).toHaveCount(0);
});

test('non-teacher role never requests teacher workspace', async ({ page }) => {
  await auth(page, { ...teacher, role: 'student', roles: ['student'] });
  let reads = 0;
  await page.route('**/api/v1/schools/teacher-workspace', route => {
    reads += 1;
    return json(route, { personas: { platformTrainer: false, schoolTeacher: false }, schools });
  });
  await page.goto('/school-teacher-dashboard?schoolId=school-b');
  await expect(page.getByText('هذه الصفحة مخصصة لمعلم المدرسة أو لمدير المنصة.')).toBeVisible();
  expect(reads).toBe(0);
});

test('classroom entry consumes the authorized school/assignment and never inherits another school session', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true }, schools,
  }));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', route => json(route, {
    paths: [{ id: 'path-1', code: 'PATH', name: 'قدرات' }],
    subjects: [{ id: 'math-a', pathId: 'path-1', code: 'MA', name: 'رياضيات أ' }, { id: 'math-b', pathId: 'path-1', code: 'MB', name: 'رياضيات ب' }],
  }));
  await page.route('**/api/v1/classroom/teacher/sessions', route => json(route, { sessions: [{
    id: 'other-school-session', schoolId: 'school-a', classId: 'class-a', subjectId: 'math-a',
    teacherId: 'teacher-1', status: 'draft', day: '', period: null, publishedMode: 'single',
    activeBatchId: '', activeQuestionOrdinal: null, pinExpiresAt: '', revision: 1,
    startedAt: null, endedAt: null, createdAt: '', updatedAt: '',
  }] }));
  const requestedSchools: string[] = [];
  await page.route('**/api/v1/classroom/questions*', route => {
    const url = new URL(route.request().url());
    requestedSchools.push(url.searchParams.get('schoolId') || '');
    return json(route, { items: [], page: 1, limit: 30, hasMore: false });
  });
  await page.route('**/api/v1/schools/*/roster?*', route => json(route, {
    members: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  }));
  await page.goto('/school-teacher-dashboard/classroom?schoolId=school-b&assignmentId=assign-b');
  await expect(page.getByRole('heading', { name: 'نطاق التدريس' })).toBeVisible();
  await expect(page.getByRole('button', { name: /مدرسة باء · الثاني باء/ })).toHaveClass(/border-indigo-500/);
  await expect(page.getByText('الحصة الحالية')).toHaveCount(0);
  await expect.poll(() => requestedSchools).toContain('school-b');
  expect(requestedSchools).not.toContain('school-a');

  await page.getByRole('button', { name: /مدرسة ألف · الأول ألف/ }).click();
  await expect(page).toHaveURL(/schoolId=school-a&assignmentId=assign-a/);
  await expect(page.getByRole('button', { name: /مدرسة ألف · الأول ألف/ })).toHaveClass(/border-indigo-500/);
  await expect.poll(() => requestedSchools).toContain('school-a');
  await page.goBack();
  await expect(page.getByRole('button', { name: /مدرسة باء · الثاني باء/ })).toHaveClass(/border-indigo-500/);
  await page.reload();
  await expect(page.getByRole('button', { name: /مدرسة باء · الثاني باء/ })).toHaveClass(/border-indigo-500/);
});

test('classroom rejects a revoked school assignment instead of silently choosing another class', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true }, schools: [schools[0]],
  }));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', route => json(route, { paths: [], subjects: [] }));
  await page.route('**/api/v1/classroom/teacher/sessions', route => json(route, { sessions: [] }));
  let questionRequests = 0;
  await page.route('**/api/v1/classroom/questions*', route => {
    questionRequests += 1;
    return json(route, { items: [], page: 1, limit: 30, hasMore: false });
  });
  await page.goto('/school-teacher-dashboard/classroom?schoolId=school-b&assignmentId=assign-b');
  await expect(page.getByRole('alert')).toContainText('النطاق المحدد لم يعد ضمن تكليفاتك');
  expect(questionRequests).toBe(0);
  await expect(page.getByText('الحصة الحالية')).toHaveCount(0);
});

test('teacher overview counts each class roster once across multiple subject assignments', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true },
    schools: [{
      schoolId: 'school-a', schoolName: 'مدرسة ألف', source: 'membership',
      assignments: [
        { assignmentId: 'math-a', classId: 'class-a', className: 'الأول ألف', subjectId: 'math', studentCount: 11 },
        { assignmentId: 'science-a', classId: 'class-a', className: 'الأول ألف', subjectId: 'science', studentCount: 11 },
        { assignmentId: 'math-b', classId: 'class-b', className: 'الثاني ألف', subjectId: 'math', studentCount: 23 },
      ],
    }],
  }));
  await page.goto('/school-teacher-dashboard?schoolId=school-a');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();
  const rosterCard = page.getByText('طلاب فصولي',{exact:true}).locator('xpath=../..');
  await expect(rosterCard).toContainText('34');
  await expect(rosterCard).not.toContainText('45');
});

test('teacher class total is stable when two subject assignments have stale roster snapshots', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true },
    schools: [{
      schoolId: 'school-a', schoolName: 'مدرسة ألف', source: 'membership',
      assignments: [
        { assignmentId: 'math-a', classId: 'class-a', className: 'الأول ألف', subjectId: 'math', studentCount: 11 },
        { assignmentId: 'science-a', classId: 'class-a', className: 'الأول ألف', subjectId: 'science', studentCount: 9 },
        { assignmentId: 'math-b', classId: 'class-b', className: 'الثاني ألف', subjectId: 'math', studentCount: 23 },
      ],
    }],
  }));
  await page.goto('/school-teacher-dashboard?schoolId=school-a');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();
  const rosterCard = page.getByText('طلاب فصولي',{exact:true}).locator('xpath=../..');
  await expect(rosterCard).toContainText('34');
  await expect(rosterCard).not.toContainText('32');
});

test('teacher overview isolates roster totals when schools share a class identifier', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true },
    schools: [
      { schoolId: 'school-a', schoolName: 'مدرسة ألف', source: 'membership', assignments: [
        { assignmentId: 'a-math', classId: 'shared-class', className: 'فصل ألف', subjectId: 'math', studentCount: 11 },
        { assignmentId: 'a-science', classId: 'shared-class', className: 'فصل ألف', subjectId: 'science', studentCount: 9 },
      ] },
      { schoolId: 'school-b', schoolName: 'مدرسة باء', source: 'membership', assignments: [
        { assignmentId: 'b-math', classId: 'shared-class', className: 'فصل باء', subjectId: 'math', studentCount: 23 },
      ] },
    ],
  }));
  await page.goto('/school-teacher-dashboard?schoolId=school-a');
  const rosterCard = page.getByText('طلاب فصولي',{exact:true}).locator('xpath=../..');
  await expect(rosterCard).toContainText('11');
  await expect(rosterCard).not.toContainText('34');
  await page.getByLabel('المدرسة الحالية').selectOption('school-b');
  await expect(rosterCard).toContainText('23');
  await expect(page.getByText('فصل ألف')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-b');
  await expect(rosterCard).toContainText('23');
  await expect(page.getByText('فصل ألف')).toHaveCount(0);
});

test('empty teacher class shows zero real students', async ({page}) => {
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace', route => json(route,{personas:{platformTrainer:false,schoolTeacher:true},schools:[{schoolId:'school-a',schoolName:'مدرسة ألف',source:'membership',assignments:[{assignmentId:'a',classId:'c',className:'فصل أ',subjectId:'math',studentCount:0}]}]}));
 await page.goto('/school-teacher-dashboard?schoolId=school-a');
 await expect(page.getByText('طلاب فصولي',{exact:true}).locator('xpath=../..')).toContainText('0');
 await expect(page.getByText('0 طلاب مسجلين')).toBeVisible();
});

test('unknown school link never substitutes a different school', async ({page}) => {
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.goto('/school-teacher-dashboard?schoolId=unknown');
 await expect(page.getByRole('alert')).toContainText('المدرسة المطلوبة غير متاحة لحسابك');
 await expect(page.getByText('مدرسة ألف')).toHaveCount(0);
 await expect(page.getByText('مدرسة باء')).toHaveCount(0);
});

test('teacher assessments load from server and learning evidence supports 5-status and source switching', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true }, schools,
  }));
  await page.route('**/api/v1/schools/school-a/roster*', route => json(route, {
    members: [
      { userId: 'real-student-1', name: 'خالد عبدالله', role: 'student', classIds: ['class-a'] },
      { userId: 'real-student-2', name: 'عمر القحطاني', role: 'student', classIds: ['class-a'] },
    ],
    pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
  }));
  const assessmentRequests: string[] = [];
  await page.route('**/api/v1/assessments*', route => {
    const reqUrl = route.request().url();
    assessmentRequests.push(reqUrl);
    const query = new URL(reqUrl).searchParams;
    if (query.get('ownedByMe') === 'true') {
      expect(query.has('schoolId')).toBe(false);
      return json(route, { ownedByMe: true, items: [], page: 1, limit: 20, hasMore: false });
    }
    expect(query.get('schoolId')).toBe('school-a');
    expect(['100', '25']).toContain(query.get('limit'));
    return json(route, {
      items: [
        { id: 'srv-1', code: 'TCH-1', title: 'اختبار خادمي موجه', kind: 'normal', normalMode: 'exam', workflowStatus: 'draft', isPublished: false, totalQuestions: 10 },
      ], page: 1, limit: Number(query.get('limit')), hasMore: false,
    });
  });

  const evidenceRequests: string[] = [];
  await page.route('**/api/v1/learning/evidence*', route => {
    const url = route.request().url();
    evidenceRequests.push(url);
    const query = new URL(url).searchParams;
    expect(query.get('schoolId')).toBe('school-a');
    expect(query.get('subjectId')).toBe('math-a');
    expect(Number(query.get('limit'))).toBeLessThanOrEqual(30);
    const source = query.get('source') || 'school_assessment';
    const resultPage = Number(query.get('page'));
    return json(route, {
      source,
      subjectId: 'math-a',
      days: 30,
      policy: { minimumAnswers: 5, supportBelow: 60, readyFrom: 80 },
      coverage: 'school_scoped_students',
      total: 31,
      filteredTotal: 31,
      page: resultPage,
      limit: 30,
      summary: { unmeasured: 0, insufficient: 1, support: 0, developing: 0, ready: 1 },
      students: resultPage === 2 ? [
        { id: 'last-student', name: 'طالب الصفحة الثانية', status: 'unmeasured', skillCount: 0, skills: [] },
      ] : [
        {
          id: 'real-student-1',
          name: source === 'platform_self_study' ? 'خالد عبدالله (ذاتي)' : 'خالد عبدالله',
          status: 'ready',
          skillCount: 1,
          skills: [{ id: 'sk-1', name: 'التناسب', accuracy: 88, questions: 8, correct: 7, tests: 1, status: 'ready' }],
        },
        {
          id: 'real-student-2',
          name: 'عمر القحطاني',
          status: 'insufficient',
          skillCount: 1,
          skills: [{ id: 'sk-2', name: 'الكسور', accuracy: 50, questions: 2, correct: 1, tests: 1, status: 'insufficient' }],
        },
      ],
    });
  });

  await page.goto('/school-teacher-dashboard?schoolId=school-a');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();

  // Overview KPI reflects server assessments count (1)
  const countCard = page.getByText('اختبارات المدرسة').locator('xpath=../..');
  await expect(countCard).toContainText('1');

  // Navigate to learning-evidence tab and verify real evidence + source toggle
  await page.getByRole('navigation', { name: 'تنقل لوحة معلم المدرسة' }).getByText('التعلم والجاهزية').click();
  await expect(page).toHaveURL(/tab=learning-evidence/);
  await expect(page.getByTestId('teacher-learning-evidence')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'المادة للتعلم والجاهزية' }).locator('option:checked')).toHaveText('القدرات الكمية');
  await expect(page.getByText('سياسة القياس: الحد الأدنى 5 إجابات')).toBeVisible();
  await expect(page.getByText('خالد عبدالله')).toBeVisible();
  await expect(page.getByTestId('teacher-learning-evidence').locator('span', { hasText: 'شواهد غير كافية' }).first()).toBeVisible();
  await page.getByRole('navigation', { name: 'صفحات شواهد التعلم' }).getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('طالب الصفحة الثانية')).toBeVisible();
  expect(evidenceRequests.some(url => new URL(url).searchParams.get('page') === '2')).toBe(true);

  // Switch source to platform_self_study
  await page.getByRole('button', { name: 'الدراسة الذاتية' }).click();
  await expect(page.getByText('خالد عبدالله (ذاتي)')).toBeVisible();
  expect(evidenceRequests.some(u => u.includes('source=platform_self_study'))).toBe(true);

  // Navigate to assessments tab and verify server item renders without localStorage draft box
  await page.getByRole('navigation', { name: 'تنقل لوحة معلم المدرسة' }).getByText('اختباراتي وتكليفاتي').click();
  await expect(page).toHaveURL(/tab=assessments/);
  await expect(page.getByText('اختبار خادمي موجه')).toBeVisible();
  await expect(page.getByRole('button', { name: 'معاينة', exact: true })).toBeDisabled();
  await expect(page.getByTestId('workflow-status-badge').first()).toHaveText('مسودة');
  for (const label of ['رفع للمراجعة', 'اعتماد ونشر', 'إرجاع لمسودة']) {
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText('المسودات والتكليفات المحفوظة محلياً')).toHaveCount(0);
  expect(assessmentRequests.some((u) => { const query = new URL(u).searchParams; return query.get('schoolId') === 'school-a' && query.get('limit') === '25'; })).toBe(true);
});

test('teacher workspace A -> B -> A school switch discards delayed B assessment response', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace', route => json(route, {
    personas: { platformTrainer: false, schoolTeacher: true }, schools,
  }));
  await page.route('**/api/v1/schools/*/roster*', route => json(route, {
    members: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
  }));
  await page.route('**/api/v1/learning/evidence*', route => json(route, {
    source: 'school_assessment', subjectId: 'math-a', days: 30,
    policy: { minimumAnswers: 5, supportBelow: 60, readyFrom: 80 },
    coverage: 'school_scoped_students', total: 0, filteredTotal: 0, page: 1, limit: 30,
    summary: { unmeasured: 0, insufficient: 0, support: 0, developing: 0, ready: 0 }, students: [],
  }));
  await page.route('**/api/v1/assessments*', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    if (query.get('ownedByMe') === 'true') {
      expect(query.has('schoolId')).toBe(false);
      return json(route, { ownedByMe: true, items: [], page: 1, limit: 20, hasMore: false });
    }
    expect(['100', '25']).toContain(query.get('limit'));
    const schoolId = query.get('schoolId');
    expect(['school-a', 'school-b']).toContain(schoolId);
    if (schoolId === 'school-b') {
      await new Promise((r) => setTimeout(r, 450));
      return json(route, {
        items: [{ id: 'b-1', code: 'B-1', title: 'اختبار مدرسة باء المتأخر', kind: 'normal', workflowStatus: 'draft', isPublished: false, totalQuestions: 5 }], page: 1, limit: Number(query.get('limit')), hasMore: false,
      });
    }
    return json(route, {
      items: [{ id: 'a-1', code: 'A-1', title: 'اختبار مدرسة ألف المعتمد', kind: 'normal', workflowStatus: 'draft', isPublished: false, totalQuestions: 8 }], page: 1, limit: Number(query.get('limit')), hasMore: false,
    });
  });

  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=assessments');
  await expect(page.getByText('اختبار مدرسة ألف المعتمد')).toBeVisible();

  // Switch A -> B -> A while the delayed B list request is actually outstanding.
  const requestedB = page.waitForRequest(req => { const url = new URL(req.url()); return url.pathname === '/api/v1/assessments' && url.searchParams.get('schoolId') === 'school-b' && url.searchParams.get('limit') === '25'; });
  await page.getByLabel('المدرسة الحالية').selectOption('school-b');
  await requestedB;
  await page.getByLabel('المدرسة الحالية').selectOption('school-a');
  await page.waitForTimeout(600);

  await expect(page.getByText('اختبار مدرسة ألف المعتمد')).toBeVisible();
  await expect(page.getByText('اختبار مدرسة باء المتأخر')).toHaveCount(0);
});

for(const assignmentOutcome of ['saved','uncertain'] as const) test(`teacher support group handoff only assigns chosen evidenced students, never a whole class (${assignmentOutcome})`, async ({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{paths:[{id:'p',name:'قدرات',code:'p'}],subjects:[{id:'math-a',pathId:'p',name:'قدرات كمي',code:'m'}],levels:[]}));
 await page.route('**/api/v1/learning/evidence*',route=>json(route,{subjectId:'math-a',source:'school_assessment',days:30,page:1,limit:30,total:4,filteredTotal:4,coverage:'school_scoped_students',
   policy:{minimumAnswers:5,supportBelow:60,readyFrom:80},summary:{support:2,insufficient:1,ready:1,developing:0,unmeasured:0},students:[
   ...[['s1','طالب دعم أول',5,1,20,'support'],['s2','طالب دعم ثان',6,2,33.3,'support'],['s3','طالب ناقص الأدلة',2,0,0,'insufficient'],['s4','طالب جيد',5,5,100,'ready']].map(([id,name,questions,correct,accuracy,status])=>({id,name,status,skillCount:1,skills:[{id:'skill-a',name:'الكسور',questions,correct,accuracy,status,tests:1}]}))]}));
 await page.route('**/api/v1/assessments*',route=>{
   const owns=new URL(route.request().url()).searchParams.get('ownedByMe')==='true';
   const exam={id:'published-math',code:'T1',title:'تدريب الكسور المنشور',kind:'normal',normalMode:'practice',pathId:'p',subjectId:'math-a',schoolDraftSchoolId:'school-a',workflowStatus:'approved',isPublished:true};
   return json(route,{ownedByMe:owns,page:1,limit:20,hasMore:false,items:owns?[exam,{...exam,id:'other',title:'اختبار مادة أخرى',subjectId:'math-b'}]:[]});
 });
 await page.route('**/api/v1/auth/csrf', route=>json(route,{csrfToken:'csrf-synthetic'}));
 await page.route('**/api/v1/schools/school-a/roster*',route=>json(route,{members:[{userId:'s1',name:'طالب دعم أول',status:'active',roles:['student'],classIds:['class-a']}],pagination:{page:1,limit:20,total:1,totalPages:1}}));
 const payloads: unknown[]=[];
 await page.route('**/api/v1/assessments/published-math/assignments',route=>{payloads.push(route.request().postDataJSON());return assignmentOutcome==='saved'?json(route,{id:'assignment'},201):json(route,{message:'server error'},503)});
 await page.setViewportSize({width:390,height:844});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=skills-radar');
 await page.getByRole('combobox',{name:'الفصل لرادار المهارات'}).selectOption('class-a');
 await page.getByRole('button',{name:'عرض الشواهد الفردية'}).click();
 const dialog=page.getByRole('dialog',{name:'شواهد مهارة الكسور'});
 await expect(dialog.getByText('مجموعة دعم مقترحة (2)')).toBeVisible();
 await dialog.getByRole('button',{name:'تكليف مجموعة الدعم بتدريب منشور'}).click();
 await expect(page.getByText('مجموعة دعم مهارة الكسور · 2 طالبًا')).toBeVisible();
 await expect(page.getByRole('button',{name:'اختيار لمجموعة الدعم'})).toHaveCount(1);
 await page.getByRole('button',{name:'اختيار لمجموعة الدعم'}).click();
 const group=page.getByRole('group',{name:'مجموعة دعم الكسور'});
 await expect(group.getByLabel('طالب دعم أول')).toBeChecked();
 await expect(group.getByLabel('طالب دعم ثان')).toBeChecked();
 await expect(group.getByLabel('طالب ناقص الأدلة')).toHaveCount(0);
 await expect(page.getByText('الفصول الدراسية المستهدفة')).toHaveCount(0);
 expect(payloads).toEqual([]);
 await expect(page.getByRole('button',{name:/حفظ التكليف/})).toBeDisabled();
 await group.getByLabel(/راجعت الاختبار المختار/).check();
 await page.getByRole('button',{name:/حفظ التكليف/}).click();
 await expect(page.getByRole('alert').filter({hasText:/تعذر تأكيد عضوية/})).toBeVisible();
 expect(payloads).toEqual([]);
 await group.getByLabel('طالب دعم ثان').uncheck();
 await page.getByRole('button',{name:/حفظ التكليف/}).click();
 await expect.poll(()=>payloads.length).toBe(1);
 expect(payloads[0]).toMatchObject({schoolId:'school-a',classIds:[],userIds:['s1'],expectedClassId:'class-a'});
 await expect(page.getByText('مجموعة دعم مهارة الكسور · 2 طالبًا')).toHaveCount(0);
 if(assignmentOutcome==='uncertain'){
  await expect(page.getByText(/تعذر التأكد من حفظ التكليف/)).toBeVisible();
  await expect(page.getByRole('button',{name:/حفظ التكليف/})).toHaveCount(0);
  expect(payloads.length).toBe(1);
 }
});

test('teacher overview shows real scoped roster, no invented scores, and recovers from roster failure', async ({page})=>{
 await auth(page);
 let failB=true; let callsA=0;
 const scope=[{...schools[0],assignments:[{...schools[0].assignments[0],subjectName:'رياضيات نافس'},{...schools[0].assignments[0],assignmentId:'other-a',subjectId:'read-a',subjectName:'قراءة نافس'}]},schools[1]];
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools:scope}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>json(r,{sessions:[]}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[],page:1,limit:25,hasMore:false}));
 await page.route('**/api/v1/learning/evidence*',r=>json(r,{students:[],page:1,limit:30,total:0,filteredTotal:0,summary:{}}));
 await page.route('**/api/v1/schools/*/roster?*',r=>{
   const url=new URL(r.request().url());const a=url.pathname.includes('/school-a/');
   expect(url.searchParams.get('classId')).toBe(a?'class-a':'class-b');
   if(a)callsA++;else if(failB)return json(r,{message:'تعذر التحميل'},503);
   return json(r,{members:a?[{userId:'student-a',name:'طالب حقيقي ألف',roles:['student'],status:'active',classIds:['class-a']}]:[],pagination:{page:1,limit:20,total:a?1:0,totalPages:a?1:0}});
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto('/school-teacher-dashboard?schoolId=school-a');
 await expect(page.getByText('طالب حقيقي ألف',{exact:true})).toBeVisible();
 expect(callsA).toBe(1);
 for(const text of ['فيصل بن سعد','سارة خالد المنصور','محمد الدوسري','ريان الغامدي','94%','القدرات العامة'])await expect(page.getByText(text,{exact:true})).toHaveCount(0);
 await page.getByLabel('المدرسة الحالية').selectOption('school-b');
 await expect(page.getByText('طالب حقيقي ألف',{exact:true})).toHaveCount(0);
 await expect(page.getByText('تعذر تحميل طلاب الفصول.',{exact:false})).toBeVisible();
 failB=false;await page.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByText('لا يوجد طلاب نشطون في هذا الفصل حاليًا.')).toBeVisible();
 for(const w of [390,820,1440]){await page.setViewportSize({width:w,height:900});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);}
});

test('teacher evidence is lazy, batches typed search, offers 60 days and retries only the current scope', async ({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>json(r,{sessions:[]}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[],page:1,limit:25,hasMore:false}));
 await page.route('**/api/v1/schools/*/roster?*',r=>json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
 const requests: URLSearchParams[]=[]; let fail=false;
 await page.route('**/api/v1/learning/evidence*',r=>{
   const q=new URL(r.request().url()).searchParams;
   requests.push(q);
   if(fail)return json(r,{message:'تعذر تحميل الشواهد'},503);
   return json(r,{source:q.get('source'),subjectId:q.get('subjectId'),days:Number(q.get('days')),policy:{minimumAnswers:5,supportBelow:60,readyFrom:80},coverage:'school_scoped_students',total:0,filteredTotal:0,page:Number(q.get('page')),limit:30,summary:{unmeasured:0,insufficient:0,support:0,developing:0,ready:0},students:[]});
 });
 await page.goto('/school-teacher-dashboard?schoolId=school-a');
 await expect(page.getByText('لا يوجد طلاب نشطون في هذا الفصل حاليًا.')).toBeVisible();
 // Overview uses only the roster and assessment count; no evidence API.
 expect(requests).toHaveLength(0);
 await page.getByRole('navigation',{name:'تنقل لوحة معلم المدرسة'}).getByText('التعلم والجاهزية').click();
 await expect(page.getByText('سياسة القياس: الحد الأدنى 5 إجابات')).toBeVisible();
 expect(requests).toHaveLength(1);
 const search=page.getByRole('searchbox',{name:'بحث عن طالب'});
 await search.pressSequentially('علي محمد',{delay:35});
 await expect.poll(()=>requests.at(-1)?.get('search')).toBe('علي محمد');
 expect(requests).toHaveLength(2);
 expect(requests.at(-1)?.get('schoolId')).toBe('school-a');
 await page.getByLabel('الفترة الزمنية').selectOption('60');
 await expect.poll(()=>requests.at(-1)?.get('days')).toBe('60');
 await expect(page.getByText('سياسة القياس: الحد الأدنى 5 إجابات')).toBeVisible();
 fail=true;await page.getByRole('button',{name:'الدراسة الذاتية'}).click();
 await expect(page.getByRole('alert')).toContainText('تعذر تحميل الشواهد');
 fail=false;await page.getByRole('button',{name:'إعادة محاولة الشواهد'}).click();
 await expect(page.getByText('سياسة القياس: الحد الأدنى 5 إجابات')).toBeVisible();
 expect(requests.at(-1)?.get('source')).toBe('platform_self_study');
 expect(requests.at(-1)?.get('days')).toBe('60');
 expect(requests.at(-1)?.get('search')).toBe('علي محمد');
 await page.getByLabel('فلتر حالة الجاهزية').selectOption('support');
 await expect.poll(()=>requests.at(-1)?.get('status')).toBe('support');
 await expect(page.getByText('سياسة القياس: الحد الأدنى 5 إجابات')).toBeVisible();
 const before=requests.length;
 await page.getByRole('navigation',{name:'تنقل لوحة معلم المدرسة'}).getByText('نظرة عامة').click();
 await expect(page.getByText('لا يوجد طلاب نشطون في هذا الفصل حاليًا.')).toBeVisible();
 expect(requests).toHaveLength(before);
 await page.getByRole('navigation',{name:'تنقل لوحة معلم المدرسة'}).getByText('رادار فجوات الفصول').click();
 await expect(page.getByLabel('الفترة لرادار المهارات')).toHaveValue('60');
 await expect(page.getByLabel('مصدر رادار المهارات')).toHaveValue('platform_self_study');
 const inherited=page.getByTestId('teacher-radar-inherited-filters');
 await expect(inherited).toContainText('علي محمد');
 await expect(inherited).toContainText('يحتاج دعم');
 await inherited.getByRole('button',{name:'مسح مرشحات الطلاب'}).click();
 await expect.poll(()=>requests.at(-1)?.has('search')).toBe(false);
 await expect.poll(()=>requests.at(-1)?.has('status')).toBe(false);
 await expect(inherited).toHaveCount(0);
 await page.getByLabel('الفترة لرادار المهارات').selectOption('30');
 await expect.poll(()=>requests.at(-1)?.get('days')).toBe('30');
 await page.getByLabel('مصدر رادار المهارات').selectOption('school_assessment');
 await expect.poll(()=>requests.at(-1)?.get('source')).toBe('school_assessment');
});

test('direct evidence tab loads no full roster until the overview needs it',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>json(r,{sessions:[]}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[],page:1,limit:25,hasMore:false}));
 let rosterReads=0;
 await page.route('**/api/v1/schools/*/roster?*',r=>{rosterReads++;return json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}})});
 await page.route('**/api/v1/learning/evidence*',r=>json(r,{source:'school_assessment',subjectId:'math-a',days:30,policy:{minimumAnswers:5,supportBelow:60,readyFrom:80},coverage:'school_scoped_students',total:0,filteredTotal:0,page:1,limit:30,summary:{unmeasured:0,insufficient:0,support:0,developing:0,ready:0},students:[]}));
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=learning-evidence');
 await expect(page.getByText('سياسة القياس: الحد الأدنى 5 إجابات')).toBeVisible();
 expect(rosterReads).toBe(0);
 await page.getByRole('navigation',{name:'تنقل لوحة معلم المدرسة'}).getByText('نظرة عامة').click();
 await expect(page.getByText('لا يوجد طلاب نشطون في هذا الفصل حاليًا.')).toBeVisible();
 expect(rosterReads).toBe(1);
});

test('final classroom evidence is source-linked and printable without student identity or additional report reads', async ({page},testInfo) => {
  await auth(page);
  await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
  const startedAt='2026-12-28T08:00:00Z',endedAt='2026-12-28T08:30:00Z',finalizedAt='2026-12-28T08:30:01Z';
  const session={id:'session-a',schoolId:'school-a',classId:'class-a',subjectId:'math-a',teacherId:teacher.id,status:'ended',day:'2026-12-28',period:1,startedAt,endedAt,totalQuestions:1};
  await page.route('**/api/v1/classroom/teacher/sessions?*',route=>{
    const query=new URL(route.request().url()).searchParams;
    return json(route,{sessions:query.get('history')==='true'&&query.get('schoolId')==='school-a'?[session]:[],hasMore:false,page:1});
  });
  let reads=0,denied=false;
  await page.route('**/api/v1/classroom/sessions/session-a/report',route=>{
    reads++;
    return denied?json(route,{message:'Forbidden'},403):json(route,{finalizedAt,report:{sessionId:session.id,schoolId:session.schoolId,classId:session.classId,subjectId:session.subjectId,teacherId:session.teacherId,status:'ended',startedAt,endedAt,durationMinutes:30,roster:{expected:2,joined:2,absentFromSession:0,present:2,late:0,absent:0,excused:0},attendance:[{studentId:'PRIVATE-STUDENT',studentName:'PRIVATE-NAME',status:'present',joinedAt:startedAt}],studentResponses:[{studentId:'PRIVATE-STUDENT',ordinal:1,correct:true,selectedOptionIndex:0}],questions:[{ordinal:1,questionId:'question-a',questionVersion:2,publishedAt:startedAt,answered:2,correct:1,wrong:1,unanswered:0,distribution:{}}],totals:{responses:2,correct:1},batches:[]}});
  });
  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=reports');
  await page.getByRole('button',{name:'عرض التقرير',exact:true}).click();
  const report=page.getByRole('dialog',{name:/تقرير الحصة:/});
  await expect(report.getByText('PRIVATE-NAME')).toBeVisible();
  const originalReads=reads;
  await report.getByRole('button',{name:'شاهد مهني للحصة'}).click();
  const evidence=report.getByRole('region',{name:'شاهد مهني للحصة'});
  await expect(evidence).toContainText(session.id);
  await expect(evidence).toContainText(teacher.id);
  await expect(evidence).toContainText('30');
  await expect(evidence).toContainText('عدد الإجابات');
  await expect(report).not.toContainText('PRIVATE-NAME');
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    await expect(evidence).toBeVisible();
    await expect.poll(()=>evidence.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath('professional-evidence-'+width+'.png')});
  }
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await page.emulateMedia({media:'print'});
  const print=page.locator('#classroom-professional-evidence-print');
  await expect(print.locator('article')).toHaveCSS('color','rgb(15, 23, 42)');
  await expect(print.locator('article')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await expect(print).toBeVisible();
  await expect(print).not.toContainText('PRIVATE-NAME');
  await expect(print).not.toContainText('PRIVATE-STUDENT');
  await expect(print).toContainText(session.id);
  await page.pdf({path:testInfo.outputPath('professional-evidence.pdf'),format:'A4'});
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>document.documentElement.classList.remove('dark'));
  expect(reads).toBe(originalReads);
  await report.getByRole('button',{name:'العودة لتقرير الحصة'}).click();
  await expect(report.getByText('PRIVATE-NAME')).toBeVisible();
  await report.getByRole('button',{name:'إغلاق',exact:true}).click();
  denied=true;
  await page.getByRole('button',{name:'عرض التقرير',exact:true}).click();
  await expect(report.getByRole('alert')).toContainText('تعذر تحميل التقرير النهائي');
  await expect(report.getByRole('button',{name:'شاهد مهني للحصة'})).toHaveCount(0);
  expect(reads).toBeGreaterThan(originalReads);
});

test('teacher draft worksheet requests the key separately and prints mutually exclusive views',async({page},testInfo)=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>json(r,{sessions:[]}));
 const draft={id:'draft-a',title:'ورقة رياضيات',code:'DRAFT-A',schoolDraftSchoolId:'school-a',pathId:'path-a',subjectId:'math-a',kind:'normal',ownerType:'teacher',workflowStatus:'draft',isPublished:false,isVisible:false,revision:7,currentVersion:2};
 await page.route('**/api/v1/assessments?*',r=>json(r,{ownedByMe:new URL(r.request().url()).searchParams.get('ownedByMe')==='true',items:[draft,{...draft,id:'other',title:'مدرسة أخرى',schoolDraftSchoolId:'school-b'},{...draft,id:'published',title:'اختبار منشور',workflowStatus:'approved',isPublished:true}],page:1,limit:20,hasMore:false}));
 const reads:string[]=[];
 const question={id:'question-a',version:3,sectionId:'',sortOrder:0,points:1,type:'mcq',text:'سؤال ورقة خاص',imageAssetId:'',imageAlt:'',optionsEmbeddedInImage:false,pathCode:'qudrat',videoUrl:'',difficulty:'',options:[{index:0,text:'خمسة',assetId:''},{index:1,text:'عشرة',assetId:''}]};
 const png=new PNG({width:120,height:70});
 png.data.fill(255);
 for(let y=10;y<60;y++)for(let x=10;x<110;x++)if(y===10||y===59||x===10||x===109){const i=(y*120+x)*4;png.data[i]=0;png.data[i+1]=0;png.data[i+2]=0;}
 const imageUrl='https://media.example.invalid/worksheet.png';
 await page.route(imageUrl,r=>r.fulfill({status:200,contentType:'image/png',body:PNG.sync.write(png)}));
 const illustrated={...question,id:'question-b',version:2,sortOrder:1,text:'مساحة المستطيل: $\\frac{١}{٢}$',imageAssetId:'figure-b',imageUrl,imageAlt:'رسم مستطيل',learnerPresentation:{mathDirection:'rtl'}};
 let deny=false,broken=false;
 await page.route('**/api/v1/assessments/draft-a/worksheet?*',r=>{
  const params=new URL(r.request().url()).searchParams;
  reads.push(params.get('answerKey')||'false');
  expect(params.get('expectedRevision')).toBe('7');
  if(deny)return json(r,{message:'Assessment not found'},404);
  const sheet={description:'حل الأسئلة بهدوء. <img src=https://media.example.invalid/never.png>',assessmentId:'draft-a',revision:7,assessmentVersion:2,schoolId:'school-a',schoolName:'مدرسة ألف',title:'ورقة رياضيات',pathCode:'qudrat',subjectName:'رياضيات',questions:[question,broken?{...illustrated,imageUrl:'https://media.example.invalid/broken.png'}:illustrated]};
  return json(r,{worksheet:params.get('answerKey')==='true'?{...sheet,description:undefined,answerKey:[{questionId:'question-a',questionVersion:3,correctOptionIndex:1},{questionId:'question-b',questionVersion:2,correctOptionIndex:0}]}:sheet});
 });
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=assessments');
 const own=page.getByRole('region',{name:'اختباراتي الشخصية'});
 await expect(own.getByRole('button',{name:'معاينة ورقة عمل'})).toHaveCount(1);
 await own.getByRole('button',{name:'معاينة ورقة عمل'}).click();
 const dialog=page.getByRole('dialog',{name:'معاينة ورقة العمل'});
 await expect(dialog.getByText('سؤال ورقة خاص',{exact:true})).toBeVisible();
 await expect(dialog.getByText('حل الأسئلة بهدوء. <img src=https://media.example.invalid/never.png>',{exact:true})).toBeVisible();
 await expect(dialog.locator('img[src*=never]')).toHaveCount(0);
 await expect.poll(()=>dialog.getByRole('img',{name:'رسم مستطيل'}).evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth===120)).toBe(true);
 await expect(dialog.locator('[data-math-direction=rtl]').first()).toBeVisible();
 expect(reads.every(value=>value==='false')).toBe(true);
 await expect(dialog.getByText('نموذج إجابة خاص بالمعلم',{exact:true})).toHaveCount(0);
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:900});
  await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('worksheet-'+width+'.png')});
 }
 await page.evaluate(()=>document.documentElement.classList.add('dark'));
 await page.emulateMedia({media:'print'});
 const print=page.locator('#teacher-worksheet-print');
 await expect(print.locator('article')).toHaveCSS('color','rgb(15, 23, 42)');
 await expect(print.locator('article')).toHaveCSS('background-color','rgb(255, 255, 255)');
 await expect(print).toContainText('سؤال ورقة خاص');
 await expect(print).toContainText('حل الأسئلة بهدوء.');
 await expect(print).not.toContainText('نموذج إجابة خاص بالمعلم');
 await expect(print.getByText('السؤال 1',{exact:true})).toHaveCSS('color','rgb(71, 85, 105)'); // slate-600, not dark-remapped
 await page.pdf({path:testInfo.outputPath('worksheet.pdf'),format:'A4'});
 await page.emulateMedia({media:'screen'});
 await page.evaluate(()=>document.documentElement.classList.remove('dark'));
 await dialog.getByRole('button',{name:'عرض نموذج الإجابة'}).click();
 await expect(dialog.getByText('نموذج إجابة خاص بالمعلم',{exact:true})).toBeVisible();
 await expect(dialog).not.toContainText('سؤال ورقة خاص');
 await expect(dialog).not.toContainText('حل الأسئلة بهدوء.');
 expect(reads.at(-1)).toBe('true');
 // Answer-key warning computed color identical in light and dark print:
 // dark remaps rose-800 to a pale pink that washes out on white paper.
 const warning=print.getByText(/غير مخصص للتوزيع على الطلاب/);
 for(const dark of [false,true]){
  await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
  await page.emulateMedia({media:'print'});
  await expect(warning).toHaveCSS('color','rgb(159, 18, 57)'); // rose-800
  await expect(print.locator('article')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await page.emulateMedia({media:'screen'});
 }
 await page.evaluate(()=>document.documentElement.classList.remove('dark'));
 await page.emulateMedia({media:'print'});
 await expect(print).toContainText('نموذج إجابة خاص بالمعلم');
 await expect(print).not.toContainText('سؤال ورقة خاص');
 await expect(print.getByRole('img')).toHaveCount(0);
 await page.pdf({path:testInfo.outputPath('worksheet-key.pdf'),format:'A4'});
 await page.emulateMedia({media:'screen'});
 await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();
 deny=true;
 await own.getByRole('button',{name:'معاينة ورقة عمل'}).click();
 await expect(dialog.getByRole('alert')).toBeVisible();
 await expect(dialog.getByRole('button',{name:'طباعة / PDF'})).toHaveCount(0);
 expect(reads.at(-1)).toBe('false');
 await dialog.getByRole('button',{name:'إغلاق',exact:true}).click();
 deny=false;
 broken=true;
 await page.route('https://media.example.invalid/broken.png',r=>r.abort('failed'));
 await own.getByRole('button',{name:'معاينة ورقة عمل'}).click();
 await expect.poll(()=>dialog.getByRole('img',{name:'رسم مستطيل'}).evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth===0)).toBe(true);
 await dialog.getByRole('button',{name:'طباعة / PDF'}).click();
 await expect(dialog.getByRole('alert')).toContainText('لم تكتمل وسائط الورقة');
 broken=false;
 await dialog.getByRole('button',{name:'إعادة تحميل الورقة'}).click();
 await expect.poll(()=>dialog.getByRole('img',{name:'رسم مستطيل'}).evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth===120)).toBe(true);
 await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('saved classroom evidence index reads only the scoped page and opens the witness directly',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 const startedAt='2026-12-28T08:00:00Z',endedAt='2026-12-28T08:30:00Z',finalizedAt='2026-12-28T08:30:01Z';
 const saved={id:'saved-a',schoolId:'school-a',classId:'class-a',subjectId:'math-a',teacherId:teacher.id,status:'ended',day:'2026-12-28',period:1,startedAt,endedAt,totalQuestions:1};
 const missing={...saved,id:'no-snapshot',period:2};
 const legacy={...saved,id:'legacy-a',period:3};
 const partial={...saved,id:'partial-a',period:4};
 const historyReads:string[]=[];let reportReads=0,fullTaxonomyReads=0;
 await page.route('**/api/v1/classroom/teacher/sessions?*',r=>{
  const query=new URL(r.request().url()).searchParams;
  if(query.get('history')!=='true')return json(r,{sessions:[]});
  historyReads.push(query.toString());
  const items=query.get('schoolId')==='school-a'?(query.get('evidenceOnly')==='true'?[saved,legacy,partial]:[saved,missing,legacy,partial]):[];
  return json(r,{sessions:items,page:Number(query.get('page')),hasMore:false});
 });
 await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>{fullTaxonomyReads++;return json(r,{paths:[],subjects:[],skills:[]})});
 await page.route('**/api/v1/classroom/sessions/*/report',r=>{
  reportReads++;
  const id=new URL(r.request().url()).pathname.split('/').at(-2);
  return json(r,{finalizedAt,report:{sessionId:id,schoolId:saved.schoolId,classId:saved.classId,subjectId:saved.subjectId,teacherId:saved.teacherId,status:'ended',startedAt,endedAt,durationMinutes:30,roster:{expected:1,joined:1,absentFromSession:0,present:1,late:0,absent:0,excused:0},...(id==='partial-a'?{}:{attendance:[{studentId:'PRIVATE-STUDENT',studentName:'PRIVATE-NAME',status:'present',joinedAt:startedAt}]}),studentResponses:[{studentId:'PRIVATE-STUDENT',ordinal:1,correct:true,selectedOptionIndex:0}],questions:[{ordinal:1,questionId:'question-a',...(id==='saved-a'?{questionVersion:2}:{}),publishedAt:startedAt,answered:1,correct:1,wrong:0,unanswered:0,distribution:{}}],totals:{responses:1,correct:1},batches:[]}});
 });
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=reports');
 const archive=page.getByRole('region',{name:'أرشيف الحصص وتقاريرها'});
 await expect(archive.getByRole('button',{name:'عرض التقرير',exact:true})).toHaveCount(4);
 expect(reportReads).toBe(0);
 const beforeTaxonomy=fullTaxonomyReads;
 await archive.getByRole('checkbox',{name:'حصص لها تقرير نهائي محفوظ'}).check();
 await expect(archive.getByRole('button',{name:'معاينة الشاهد',exact:true})).toHaveCount(3);
 await expect.poll(()=>new URLSearchParams(historyReads.at(-1)).get('evidenceOnly')).toBe('true');
 expect(reportReads).toBe(0);
 await archive.getByRole('button',{name:'معاينة الشاهد',exact:true}).first().click();
 const report=page.getByRole('dialog',{name:/تقرير الحصة:/});
 const witness=report.getByRole('region',{name:'شاهد مهني للحصة'});
 await expect(witness).toContainText(saved.id);
 await expect(report).not.toContainText('PRIVATE-NAME');
 expect(reportReads).toBe(1);
 expect(fullTaxonomyReads).toBe(beforeTaxonomy);
 await report.getByRole('button',{name:'إغلاق',exact:true}).click();
 await archive.getByRole('button',{name:'معاينة الشاهد',exact:true}).nth(1).click();
 await expect(report.getByRole('alert')).toContainText('لا تتوفر بيانات شاهد مهني');
 await expect(report.getByRole('region',{name:'شاهد مهني للحصة'})).toHaveCount(0);
 await expect(report).not.toContainText('PRIVATE-NAME');
 expect(reportReads).toBe(2);
 await report.getByRole('button',{name:'عرض تفاصيل التقرير'}).click();
 await expect(report.getByText('PRIVATE-NAME')).toBeVisible();
 expect(reportReads).toBe(2);
 await report.getByRole('button',{name:'إغلاق',exact:true}).click();
 await archive.getByRole('button',{name:'معاينة الشاهد',exact:true}).last().click();
 await expect(report.getByRole('alert')).toContainText('لا تتوفر بيانات شاهد مهني');
 await report.getByRole('button',{name:'عرض تفاصيل التقرير'}).click();
 await expect(report.getByText(/لا يحتوي على إجابات فردية محفوظة/)).toBeVisible();
 await expect(report).not.toContainText('PRIVATE-NAME');
 expect(reportReads).toBe(3);
 await report.getByRole('button',{name:'إغلاق',exact:true}).click();
 await archive.getByRole('checkbox',{name:'حصص لها تقرير نهائي محفوظ'}).uncheck();
 await expect(archive.getByRole('button',{name:'عرض التقرير',exact:true})).toHaveCount(4);
 expect(historyReads).toHaveLength(3);
});

test('teacher classroom banner is scoped to current school and never opens another school live session',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/schools/*/roster?*',r=>json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[]}));
 const reads:string[]=[];
 const schoolLive={id:'other-school-session',teacherId:teacher.id,schoolId:'school-b',classId:'class-b',subjectId:'math-b',status:'live'};
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>{
   reads.push(new URL(r.request().url()).searchParams.get('schoolId')||'');
   return json(r,{sessions:[schoolLive]});
 });
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=overview');
 await expect(page.getByTestId('teacher-workspace')).toBeVisible();
 await expect.poll(()=>reads.length).toBeGreaterThan(0);
 await expect(page.getByText('● حصة ذكية جارية الآن')).toHaveCount(0);
 expect(reads.every(id=>id==='school-a')).toBe(true);
 await page.getByLabel('المدرسة الحالية').selectOption('school-b');
 await expect(page.getByText('● حصة ذكية جارية الآن')).toBeVisible();
 await expect.poll(()=>reads.at(-1)).toBe('school-b');
 await page.getByRole('button',{name:/العودة لشاشة الحصة/}).click();
 await expect(page).toHaveURL(/other-school-session/);
});

test('switching school through history invalidates the open scheduler and never reopens it on return',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/schools/*/roster?*',r=>json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[]}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>json(r,{sessions:[]}));
 let creates=0;
 await page.route('**/api/v1/classroom/sessions',r=>{if(r.request().method()==='POST')creates++;return json(r,{message:'unexpected create'},400)});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=smart-classroom');
 await page.getByRole('button',{name:/إطلاق حصة الآن/}).click();
 const modal=page.getByRole('dialog',{name:'إعداد وإطلاق الحصة الذكية'});
 await expect(modal).toBeVisible();
 const goSchool=async(id:string)=>page.evaluate(school=>{
  const url=new URL(location.href);url.searchParams.set('schoolId',school);
  history.pushState(history.state,'',url);dispatchEvent(new PopStateEvent('popstate',{state:history.state}));
 },id);
 await goSchool('school-b');
 await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-b');
 await expect(modal).toHaveCount(0);
 await goSchool('school-a');
 await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-a');
 await expect(modal).toHaveCount(0);
 expect(creates).toBe(0);
});

test('late ending response from school A cannot clear school B live banner',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools}));
 await page.route('**/api/v1/schools/*/roster?*',r=>json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[]}));
 await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-teacher'}));
 const a={id:'live-a',teacherId:teacher.id,schoolId:'school-a',classId:'class-a',subjectId:'math-a',status:'live'};
 const b={id:'live-b',teacherId:teacher.id,schoolId:'school-b',classId:'class-b',subjectId:'math-b',status:'live'};
 let endedA=false,release!:()=>void,started!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve});
 const requestStarted=new Promise<void>(resolve=>{started=resolve});
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>{
  const schoolId=new URL(r.request().url()).searchParams.get('schoolId');
  return json(r,{sessions:schoolId==='school-a'?(endedA?[]:[a]):[b]});
 });
 await page.route('**/api/v1/classroom/sessions/live-a/end',async r=>{started();await gate;endedA=true;return json(r,{report:{},finalizedAt:'2026-12-29T12:00:00Z'})});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=overview');
 await expect(page.getByText('● حصة ذكية جارية الآن')).toBeVisible();
 const end=page.getByRole('button',{name:/إنهاء الحصة/});
 await end.click();await requestStarted;
 await expect(end).toBeDisabled();
 await page.getByLabel('المدرسة الحالية').selectOption('school-b');
 await expect(page.getByText('● حصة ذكية جارية الآن')).toBeVisible();
 await expect(end).toBeEnabled();
 const endedResponse=page.waitForResponse(r=>r.url().endsWith('/sessions/live-a/end'));
 release();await endedResponse;
 await expect(page.getByText('● حصة ذكية جارية الآن')).toBeVisible();
 await expect(page.getByText(/تم إنهاء الحصة الذكية بنجاح/)).toHaveCount(0);
 await page.getByRole('button',{name:/العودة لشاشة الحصة/}).click();
 await expect(page).toHaveURL(/live-b/);
});


test('teacher worksheet instructions reset when explicit subject changes or compose closes',async({page})=>{
 await auth(page);
 const school={...schools[0],assignments:[...schools[0].assignments,{assignmentId:'assign-english',classId:'class-a',className:'الأول ألف',subjectId:'english-a',subjectName:'الإنجليزية',studentCount:11}]};
 await page.route('**/api/v1/schools/teacher-workspace',r=>json(r,{personas:{platformTrainer:false,schoolTeacher:true},schools:[school]}));
 await page.route('**/api/v1/schools/*/roster?*',r=>json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>json(r,{sessions:[]}));
 await page.route('**/api/v1/assessments*',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 const taxonomy={paths:[{id:'path-1',code:'P',name:'المسار'}],subjects:[{id:'math-a',pathId:'path-1',name:'الرياضيات'},{id:'english-a',pathId:'path-1',name:'الإنجليزية'}],skills:[{id:'skill-a',subjectId:'math-a',name:'الكسور'}]};
 await page.route('**/api/v1/taxonomy/bootstrap?*',r=>json(r,taxonomy));
 await page.route('**/api/v1/questions?*',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/questions/collection-catalog?*',r=>json(r,{items:[]}));
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=assessments');
 const open=async()=>{await page.getByRole('button',{name:'إنشاء اختبار جديد'}).click();await page.getByRole('button',{name:/إنشاء بالمواصفات من بنك الأسئلة المعتمد/}).click();};
 await open();
 const dialog=page.getByRole('dialog');
 const subject=dialog.getByLabel('المادة الدراسية للاختبار');
 const instructions=dialog.getByLabel('هدف الاختبار وتعليماته للطالب');
 await expect(subject).toHaveValue('math-a');
 await instructions.fill('تعليمات الكسور');
 await subject.selectOption('english-a');
 await expect(instructions).toHaveValue('');
 await instructions.fill('English instructions');
 await dialog.getByRole('button',{name:'إلغاء',exact:true}).click();
 await open();
 await expect(instructions).toHaveValue('');
});
