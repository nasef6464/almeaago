import { expect, test, type Page, type Route } from '@playwright/test';

const schoolAdmin = {
  id: 'director-1',
  email: 'director@example.com',
  name: 'مدير المدرسة',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'school_admin',
  roles: ['school_admin'],
};
const supervisor = {
  id: 'supervisor-1',
  email: 'supervisor@example.com',
  name: 'المشرف',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'supervisor',
  roles: ['supervisor'],
};
const student = {
  id: 'student-1',
  email: 'student@example.com',
  name: 'الطالب',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'student',
  roles: ['student'],
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function auth(page: Page, user: typeof schoolAdmin | typeof supervisor | typeof student) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-intervention' }));
}

const taxonomy = {
  paths: [{ id: 'path-1', code: 'QDR', name: 'القدرات', description: '', sortOrder: 1 }],
  subjects: [{ id: 'subject-1', pathId: 'path-1', code: 'QNT', name: 'الكمي', sortOrder: 1 }],
  skills: [{ id: 'skill-1', subjectId: 'subject-1', parentSkillId: '', code: 'RATIO', name: 'النسبة', description: '', kind: 'main', sortOrder: 1 }],
};

const baseIntervention = {
  id: 'intervention-1',
  schoolId: 'school-1',
  classId: 'class-1',
  studentId: 'student-1',
  pathId: 'path-1',
  subjectId: 'subject-1',
  skillId: 'skill-1',
  actionType: 'study_plan',
  studyPlanId: 'plan-school-1',
  status: 'active',
  assignedBy: 'director-1',
  followUpAt: null,
  remediationThreshold: 65,
  minimumEvidence: 3,
  baseline: { evidenceCount: 5, correct: 2, accuracy: 40, measuredAt: '2026-09-26T09:00:00Z' },
  outcome: null,
  createdAt: '2026-09-26T09:00:00Z',
  updatedAt: '2026-09-26T09:00:00Z',
};

async function staffFoundation(page: Page, user: typeof schoolAdmin | typeof supervisor) {
  await auth(page, user);
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', (route) => json(route, taxonomy));
  await page.route('**/api/v1/schools/context', (route) =>
    json(route, {
      contexts: [{
        schoolId: 'school-1',
        schoolName: 'مدرسة المئة',
        role: user.role,
        permissions: user.role === 'school_admin'
          ? ['SCHOOL_INTERVENTIONS_VIEW', 'SCHOOL_INTERVENTIONS_MANAGE']
          : [],
        source: 'membership',
      }],
    }),
  );
  await page.route('**/api/v1/schools/school-1/classes?**', (route) =>
    json(route, {
      classes: [{ id: 'class-1', schoolId: 'school-1', code: '1A', name: 'الأول أ', status: 'active' }],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    }),
  );
  await page.route('**/api/v1/schools/school-1/roster?**', (route) =>
    json(route, {
      members: [{
        userId: 'student-1',
        name: 'طالب مستهدف',
        email: 'student@example.com',
        status: 'active',
        roles: ['student'],
        classIds: ['class-1'],
      }],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    }),
  );
}

test('school director creates intervention, measures outcome and completes it', async ({ page }) => {
  await staffFoundation(page, schoolAdmin);
  let rows: any[] = [];
  let createCalls = 0;
  let measureCalls = 0;
  let patchCalls = 0;

  await page.route('**/api/v1/interventions/staff/intervention-1/measure', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
    expect(JSON.parse(route.request().postData() || '{}').expectedUpdatedAt).toBe('2026-09-26T09:00:00Z');
    measureCalls += 1;
    const measured = {
      ...rows[0],
      outcome: { evidenceCount: 4, correct: 3, accuracy: 75, measuredAt: '2026-09-28T09:00:00Z' },
      updatedAt: '2026-09-28T09:00:00Z',
    };
    rows = [measured];
    return json(route, {
      outcome: { intervention: measured, confidence: 'measured', delta: 35, thresholdMet: true },
    });
  });

  await page.route('**/api/v1/interventions/staff/intervention-1', async (route) => {
    expect(route.request().method()).toBe('PATCH');
    const body = JSON.parse(route.request().postData() || '{}');
    expect(body.status).toBe('completed');
    expect(body.expectedUpdatedAt).toBe('2026-09-28T09:00:00Z');
    patchCalls += 1;
    rows = [{ ...rows[0], status: 'completed', updatedAt: '2026-09-28T10:00:00Z' }];
    return json(route, { intervention: rows[0] });
  });

  await page.route('**/api/v1/interventions/staff**', async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname !== '/api/v1/interventions/staff') {
      return route.fallback();
    }
    if (request.method() === 'GET') {
      const url = new URL(request.url());
      expect(url.searchParams.get('schoolId')).toBe('school-1');
      expect(url.searchParams.get('classId')).toBe('class-1');
      expect(url.searchParams.get('limit')).toBe('50');
      return json(route, { items: rows, page: 1, limit: 50, hasMore: false });
    }
    expect(request.method()).toBe('POST');
    expect(request.headers()['x-csrf-token']).toBe('csrf-intervention');
    const body = JSON.parse(request.postData() || '{}');
    expect(body).toMatchObject({
      schoolId: 'school-1',
      classId: 'class-1',
      studentId: 'student-1',
      pathId: 'path-1',
      subjectId: 'subject-1',
      skillId: 'skill-1',
      remediationThreshold: 65,
      minimumEvidence: 3,
    });
    createCalls += 1;
    rows = [baseIntervention];
    return json(route, { intervention: baseIntervention }, 201);
  });

  await page.goto('/school-director-dashboard/interventions');
  await expect(page.getByRole('heading', { name: 'التدخلات والخطط العلاجية' })).toBeVisible();
  await page.getByLabel('مادة التدخل').selectOption('subject-1');
  await page.getByLabel('مهارة التدخل').selectOption('skill-1');
  await page.getByRole('button', { name: 'إنشاء خطة علاج' }).click();
  await expect.poll(() => createCalls).toBe(1);
  await expect(page.getByText('دقة الإجابات قبل التدخل: 40.0% (5 أدلة)')).toBeVisible();

  await page.getByRole('button', { name: 'قياس النتيجة' }).click();
  await expect.poll(() => measureCalls).toBe(1);
  await expect(page.getByText(/التحسن 35.0 نقطة/)).toBeVisible();

  await page.getByRole('button', { name: 'إكمال' }).click();
  await expect.poll(() => patchCalls).toBe(1);
});

test('class scoped supervisor sends only exact class intervention reads', async ({ page }) => {
  await staffFoundation(page, supervisor);
  let reads = 0;
  await page.route('**/api/v1/interventions/staff?**', (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('schoolId')).toBe('school-1');
    expect(url.searchParams.get('classId')).toBe('class-1');
    reads += 1;
    return json(route, { items: [baseIntervention], page: 1, limit: 50, hasMore: false });
  });

  await page.goto('/supervisor-dashboard/interventions');
  await expect(page.getByRole('heading', { name: 'التدخلات والخطط العلاجية' })).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(0);
  await expect(page.locator('article').getByText('النسبة', { exact: true })).toBeVisible();
  await expect(page.locator('article').getByText('قيد المتابعة', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'حالة التدخل' })).toHaveValue('active');
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('main[dir="rtl"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await test.info().attach('school-interventions-' + width, {
      body: await page.screenshot(), contentType: 'image/png',
    });
  }
});

test('mobile student sees school intervention linked to generated study plan', async ({ page }) => {
  test.setTimeout(90_000);
  await auth(page, student);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', (route) =>
    json(route, { paths: taxonomy.paths, subjects: taxonomy.subjects }),
  );
  let schoolReviewClosed = false;
  await page.route('**/api/v1/interventions/mine?**', (route) => {
    const status = schoolReviewClosed ? 'completed' : 'active';
    const requested = new URL(route.request().url()).searchParams.get('status');
    return json(route, { items: requested === status ? [{...baseIntervention, status, skillName: 'النسبة'}] : [],
      page: 1, limit: 20, hasMore: false });
  });

  const plan = {
    id: 'plan-school-1',
    studentId: 'student-1',
    name: 'خطة علاج النسبة من المدرسة',
    pathId: 'path-1',
    subjectIds: ['subject-1'],
    courseIds: [],
    startDate: '2026-09-26',
    endDate: '2026-10-09',
    skipCompletedQuizzes: true,
    offDays: [],
    dailyMinutes: 30,
    preferredStartTime: '17:00',
    status: 'active',
    itemCount: 0,
    createdAt: '2026-09-26T09:00:00Z',
    updatedAt: '2026-09-26T09:00:00Z',
    items: [],
  };
  const personalPlan = { ...plan, id: 'plan-personal', name: 'خطتي الشخصية' };
  await page.route('**/api/v1/study-plans/plan-school-1', (route) =>
    json(route, { plan: { ...plan, courseIds: null, offDays: null, items: null } }),
  );
  await page.route('**/api/v1/study-plans/plan-personal', (route) => json(route, { plan: personalPlan }));
  await page.route('**/api/v1/study-plans/?**', (route) =>
    json(route, {
      items: [{
        id: personalPlan.id,
        studentId: plan.studentId,
        name: personalPlan.name,
        pathId: plan.pathId,
        startDate: plan.startDate,
        endDate: plan.endDate,
        skipCompletedQuizzes: plan.skipCompletedQuizzes,
        dailyMinutes: plan.dailyMinutes,
        preferredStartTime: plan.preferredStartTime,
        status: plan.status,
        itemCount: 0,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      }],
      page: 1,
      limit: 20,
      hasMore: false,
    }),
  );

  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'خططي' })).toBeVisible();
  await expect(page.getByText('خطط علاج المدرسة')).toBeVisible();
  await expect(page.getByText('النسبة', { exact: true })).toBeVisible();
  await expect(page.getByText('قيد المتابعة', { exact: true })).toBeVisible();
  await expect(page.getByText(/دقة الإجابات قبل الخطة.*40/)).toBeVisible();
  await expect(page.getByText(personalPlan.name, { exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'فتح خطة العلاج' }).click();
  await expect(page).toHaveURL(/\/plan\?planId=plan-school-1$/);
  await expect(page.getByText(plan.name, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('لا توجد مهام في هذا النطاق الزمني.')).toBeVisible();
  await page.reload();
  await expect(page.getByText(plan.name, { exact: true }).first()).toBeVisible();
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('main[dir="rtl"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await test.info().attach('student-school-plan-' + width, { body: await page.screenshot(), contentType: 'image/png' });
  }
  schoolReviewClosed = true;
  await page.goto('/plan');
  await expect(page.getByText(personalPlan.name, {exact: true}).first()).toBeVisible();
  await expect(page.getByText('أُغلقت المتابعة', {exact: true})).toBeVisible();
  await page.getByRole('link', {name: 'فتح خطة العلاج'}).click();
  await expect(page.getByText(plan.name, {exact: true}).first()).toBeVisible();

  await page.route('**/api/v1/study-plans/plan-school-1', (route) =>
    json(route, { plan: { ...plan, studentId: 'another-student' } }),
  );
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'تعذر فتح الخطة المطلوبة' })).toBeVisible();
  await expect(page.getByText(plan.name, { exact: true })).toHaveCount(0);
});

test('school director preview validates the proposed settings and waits for explicit creation', async ({ page }) => {
  test.setTimeout(90_000);
  await staffFoundation(page, schoolAdmin);
  await page.setViewportSize({ width: 390, height: 844 });
  let previews = 0;
  let creations = 0;
  await page.route('**/api/v1/interventions/staff/preview', route => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
    const input = route.request().postDataJSON();
    expect(input).toMatchObject({ schoolId: 'school-1', classId: 'class-1', studentId: 'student-1', skillId: 'skill-1' });
    previews += 1;
    return json(route, {
      preview: { startDate: '2026-12-03', endDate: '2026-12-16', dailyMinutes: 30, preferredStartTime: '17:00', minimumEvidence: input.minimumEvidence },
    });
  });
  await page.route('**/api/v1/interventions/staff**', route => {
    if (new URL(route.request().url()).pathname !== '/api/v1/interventions/staff') return route.fallback();
    if (route.request().method() === 'GET') return json(route, { items: [], page: 1, limit: 50, hasMore: false });
    creations += 1;
    expect(route.request().postDataJSON().minimumEvidence).toBe(4);
    return json(route, { intervention: { ...baseIntervention, minimumEvidence: 4 } }, 201);
  });

  await page.goto('/school-director-dashboard/interventions', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('مادة التدخل').selectOption('subject-1');
  await page.getByLabel('مهارة التدخل').selectOption('skill-1');
  await page.getByRole('button', { name: 'معاينة إعدادات الخطة' }).click();
  const pane = page.getByRole('region', { name: 'إعدادات الخطة المقترحة' });
  await expect(pane).toContainText('2026-12-03');
  await expect(pane).toContainText('2026-12-16');
  await expect(pane).toContainText('17:00');
  expect(previews).toBe(1);
  expect(creations).toBe(0);

  await page.getByLabel('أقل عدد أدلة').fill('4');
  await expect(pane).toHaveCount(0);
  await page.getByRole('button', { name: 'معاينة إعدادات الخطة' }).click();
  await expect(pane).toContainText('الحد الأدنى للأدلة');
  expect(previews).toBe(2);
  expect(creations).toBe(0);

  await page.getByRole('button', { name: 'إنشاء خطة علاج', exact: true }).click();
  await expect(page.getByText('تم إنشاء التدخل وخطة علاج الطالب لمدة 14 يومًا.')).toBeVisible();
  await expect(pane).toHaveCount(0);
  expect(creations).toBe(1);
});

test('saved support draft is reopened and assigned only by explicit approval', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await staffFoundation(page, schoolAdmin);
  let draft: (typeof baseIntervention & { studentName: string }) | undefined;
  let activationCount = 0;
  const approved = { ...baseIntervention, activatedAt: baseIntervention.updatedAt, studentName: 'طالب خطة الدعم' };
  const comparison = { confidence: 'measured', delta: 50 };
  const checked = {
    ...approved,
    updatedAt: '2026-12-04T09:00:00Z',
    baseline: { evidenceCount: 4, correct: 1, accuracy: 25 },
    outcome: { evidenceCount: 4, correct: 3, accuracy: 75 },
    schoolComparison: comparison,
  };
  let checkedOnce = false;
  let denyList = false;
  let closed = false;
  let closeAttempts = 0;
  const latestChecked = {...checked, updatedAt: '2026-12-04T09:15:00Z'};
  await page.route('**/api/v1/interventions/staff**', route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/drafts')) {
      expect(route.request().postDataJSON()).toMatchObject({ schoolId: 'school-1', classId: 'class-1', studentId: 'student-1' });
      draft = { ...baseIntervention, status: 'draft', studyPlanId: '', studentName: 'طالب خطة الدعم' };
      return json(route, { intervention: draft }, 201);
    }
    if (url.pathname.endsWith('/activate')) {
      expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
      expect(route.request().postDataJSON()).toEqual({ expectedUpdatedAt: baseIntervention.updatedAt });
      activationCount++;
      draft = undefined;
      return json(route, { intervention: approved });
    }
    if (url.pathname.endsWith('/measure')) {
      expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
      expect(route.request().postDataJSON()).toEqual({ expectedUpdatedAt: approved.updatedAt });
      checkedOnce = true;
      return json(route, { outcome: { intervention: checked, ...comparison } });
    }
    if (url.pathname.endsWith('/close')) {
      expect(route.request().method()).toBe('POST');
      expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
      expect(route.request().postDataJSON()).toEqual({expectedUpdatedAt: closeAttempts ? latestChecked.updatedAt : checked.updatedAt});
      closeAttempts++;
      if (closeAttempts === 1) return json(route, {message: 'تغير سجل المتابعة'}, 409);
      closed = true;
      return json(route, {intervention: {...checked, status: 'completed'}});
    }
    if (denyList) return json(route, {message: 'لا تملك صلاحية العرض'}, 403);
    const filter = url.searchParams.get('status');
    const items = filter === 'draft' ? (draft ? [draft] : [])
      : closed ? (filter === 'completed' ? [{...checked, status: 'completed'}] : [])
      : activationCount ? [checkedOnce ? (closeAttempts ? latestChecked : checked) : approved] : [];
    return json(route, {
      items,
      page: 1, limit: 50, hasMore: false,
    });
  });
  await page.goto('/school-director-dashboard/interventions', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('مادة التدخل').selectOption('subject-1');
  await page.getByLabel('مهارة التدخل').selectOption('skill-1');
  await page.getByRole('button', { name: 'حفظ مسودة' }).click();
  await expect(page.getByLabel('حالة التدخل')).toHaveValue('draft');
  await expect(page.getByRole('button', { name: 'اعتماد المسودة وإسنادها' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'قياس النتيجة' })).toHaveCount(0);
  const draftCard = page.getByRole('article').filter({ hasText: 'طالب خطة الدعم' });
  await expect(draftCard.getByRole('button', { name: 'اعتماد المسودة وإسنادها' })).toBeEnabled();
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(draftCard).toBeVisible();
    await draftCard.screenshot({ path: testInfo.outputPath(`intervention-draft-${width}.png`) });
  }
  expect(activationCount).toBe(0);
  await page.reload();
  await page.getByLabel('حالة التدخل').selectOption('draft');
  await page.getByRole('button', { name: 'اعتماد المسودة وإسنادها' }).click();
  await expect(page.getByText('اعتمدت خطة العلاج وأُسندت إلى الطالب.')).toBeVisible();
  await expect(page.getByText('خطة علاج مرتبطة')).toBeVisible();
  await expect(page.getByText('لا توجد مقارنة محفوظة لنتائج اختبار المدرسة.')).toBeVisible();
  await expect(draftCard.getByRole('button', {name: 'مراجعة إغلاق المتابعة'})).toHaveCount(0);
  expect(activationCount).toBe(1);
  await draftCard.getByRole('button', {name: 'مقارنة نتائج المدرسة'}).click();
  await expect(draftCard.getByText('قبل الإسناد 25.0%')).toBeVisible();
  await expect(draftCard.getByText('بعد الإسناد 75.0%')).toBeVisible();
  await page.reload();
  await expect(draftCard.getByText('فرق الدقة 50.0 نقطة مئوية')).toBeVisible();
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await draftCard.screenshot({ path: testInfo.outputPath(`intervention-school-recheck-${width}.png`) });
  }
  await draftCard.getByRole('button', {name: 'مراجعة إغلاق المتابعة'}).click();
  const confirmation = draftCard.getByRole('region', {name: 'تأكيد إغلاق المتابعة'});
  await confirmation.getByRole('button', {name: 'رجوع'}).click();
  expect(closed).toBe(false);
  await draftCard.getByRole('button', {name: 'مراجعة إغلاق المتابعة'}).click();
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({width, height});
    await confirmation.screenshot({path: testInfo.outputPath(`intervention-school-close-${width}.png`)});
  }
  await confirmation.getByRole('button', {name: 'اعتماد إغلاق المتابعة'}).click();
  await expect(page.getByRole('alert')).toContainText('راجع بيانات المتابعة بعد التحديث');
  await expect(confirmation).toHaveCount(0);
  expect(closed).toBe(false);
  await draftCard.getByRole('button', {name: 'مراجعة إغلاق المتابعة'}).click();
  await confirmation.getByRole('button', {name: 'اعتماد إغلاق المتابعة'}).click();
  await expect(draftCard.getByText('أُغلقت المتابعة')).toBeVisible();
  await expect(draftCard.getByRole('button', {name: 'مقارنة نتائج المدرسة'})).toHaveCount(0);
  await page.reload();
  await page.getByLabel('حالة التدخل').selectOption('completed');
  await expect(draftCard.getByText('فرق الدقة 50.0 نقطة مئوية')).toBeVisible();
  denyList = true;
  await page.getByRole('button', { name: 'تحديث', exact: true }).click();
  await expect(page.getByText('تعذر عرض التدخلات في هذا النطاق.')).toBeVisible();
  await expect(draftCard).toHaveCount(0);
});

test('staff can revise and discard a saved support draft without assigning it', async ({page}, testInfo) => {
  test.setTimeout(90_000);
  await staffFoundation(page, schoolAdmin);
  let draft: (typeof baseIntervention & {studentName: string}) | undefined = {
    ...baseIntervention, status: 'draft', studyPlanId: '', studentName: 'طالب المسودة',
  };
  const newRevision = '2026-12-03T08:00:00Z';
  await page.route('**/api/v1/interventions/staff**', route => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET') {
      return json(route, {items: url.searchParams.get('status') === 'draft' && draft ? [draft] : [], page: 1, limit: 50, hasMore: false});
    }
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
    if (route.request().method() === 'PUT' && url.pathname.endsWith(`/drafts/${baseIntervention.id}`)) {
      expect(route.request().postDataJSON()).toMatchObject({expectedUpdatedAt: baseIntervention.updatedAt, minimumEvidence: 5});
      draft = {...draft!, updatedAt: newRevision, minimumEvidence: 5};
      return json(route, {intervention: draft});
    }
    expect(url.pathname).toContain(`/drafts/${baseIntervention.id}/discard`);
    expect(route.request().postDataJSON()).toEqual({expectedUpdatedAt: newRevision});
    draft = undefined;
    return json(route, {discarded: true});
  });
  await page.goto('/school-director-dashboard/interventions', {waitUntil: 'domcontentloaded'});
  await page.getByLabel('حالة التدخل').selectOption('draft');
  const card = page.getByRole('article').filter({hasText: 'طالب المسودة'});
  await card.getByRole('button', {name: 'تعديل المسودة'}).click({timeout: 8_000});
  const form = card.getByRole('form', {name: 'إعدادات المسودة'});
  await form.getByLabel('الحد الأدنى للأدلة').fill('5');
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({width, height});
    await form.screenshot({path: testInfo.outputPath(`intervention-edit-draft-${width}.png`)});
  }
  await form.getByRole('button', {name: 'حفظ التعديلات'}).click();
  await expect(page.getByText('حُفظت تعديلات المسودة.')).toBeVisible();
  await page.reload();
  await page.getByLabel('حالة التدخل').selectOption('draft');
  await card.getByRole('button', {name: 'تعديل المسودة'}).click();
  await expect(form.getByLabel('الحد الأدنى للأدلة')).toHaveValue('5');
  await form.getByRole('button', {name: 'رجوع'}).click();
  await card.getByRole('button', {name: 'إلغاء المسودة', exact: true}).click();
  await card.getByRole('button', {name: 'رجوع'}).click();
  await expect(card.getByRole('button', {name: 'تعديل المسودة'})).toBeVisible();
  await card.getByRole('button', {name: 'إلغاء المسودة', exact: true}).click();
  await card.getByRole('button', {name: 'تأكيد إلغاء المسودة'}).click();
  await expect(page.getByText('لا توجد تدخلات في هذا النطاق.')).toBeVisible();
  await page.reload();
  await page.getByLabel('حالة التدخل').selectOption('draft');
  await expect(card).toHaveCount(0);
});
