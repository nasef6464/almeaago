import { test, expect } from '@playwright/test';

test('assignment reports failure honestly and saves only explicitly selected class', async ({ page }) => {
  test.setTimeout(120_000);
  let writes = 0;
  let notifications = 0;
  let body: any;
  await page.route('**/api/v1/assessments?*', route => route.fulfill({ json: { items: [{ id: 'a1', code: 'A1', title: 'اختبار تجريبي', kind: 'normal', workflowStatus: 'approved', isPublished: true }] } }));
  await page.route('**/api/v1/auth/csrf', route => route.fulfill({ json: { csrfToken: 'csrf' } }));
  await page.route('**/api/v1/notifications/**', route => { notifications++; return route.fulfill({ status: 500 }); });
  await page.route('**/api/v1/assessments/a1/assignments', route => {
    writes++;
    body = route.request().postDataJSON();
    return route.fulfill(writes === 1 ? { status: 403, json: { message: 'غير مسموح' } } : { status: 201, json: {} });
  });
  await page.goto('/tests/e2e/fixtures/supervisor-assignment.html');
  await page.getByText('توجيه / إعدادات').first().click();
  await page.getByRole('button', { name: 'حفظ التكليف للطلاب' }).click();
  await expect(page.getByRole('alert')).toContainText('اختر مدرسة');
  expect(writes).toBe(0);
  await page.getByLabel('الفصل الأول').check();
  await page.getByRole('button', { name: 'حفظ التكليف للطلاب' }).click();
  await expect(page.getByRole('alert')).toContainText('غير مسموح');
  await page.getByRole('button', { name: 'حفظ التكليف للطلاب' }).click();
  await expect(page.getByText('تم حفظ تكليف اختبار', { exact: false })).toBeVisible();
  expect(body.schoolId).toBe('school-a');
  expect(body.classIds).toEqual(['class-a']);
  expect(body.userIds).toEqual([]);
  expect(writes).toBe(2);
  expect(notifications).toBe(0);
});


test('empty and failed lists never invent exams or student scores', async ({ page }) => {
  test.setTimeout(120_000);
  let fail = false;
  await page.route('**/api/v1/assessments?*', route => fail ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: { items: [] } }));
  await page.goto('/tests/e2e/fixtures/supervisor-assignment.html');
  await expect(page.getByText('لا توجد اختبارات تطابق هذه التصفية')).toBeVisible();
  await expect(page.getByText('اختبار القدرات العامة التجريبي')).toHaveCount(0);
  await expect(page.getByText('غير متاح').first()).toBeVisible();
  fail = true;
  await page.reload();
  await expect(page.getByText('تعذر تحميل قائمة الاختبارات')).toBeVisible();
  await expect(page.getByText('لا توجد اختبارات تطابق هذه التصفية')).toHaveCount(0);
});

test('teacher roleMode with schoolId omits schoolId filter across reload and parses same-day dueDate as end of day', async ({ page }) => {
  test.setTimeout(120_000);
  const assessmentQueries: URLSearchParams[] = [];
  const questionQueries: URLSearchParams[] = [];
  let savedAssignmentBody: any = null;

  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: { id: 'teacher-1', roles: ['teacher'], name: 'معلم' } } }));
  await page.route('**/api/v1/auth/csrf', route => route.fulfill({ json: { csrfToken: 'csrf-teacher' } }));
  await page.route('**/api/v1/taxonomy/**', route => route.fulfill({
    json: {
      paths: [{ id: 'p1', code: 'QUD', name: 'قدرات' }],
      subjects: [{ id: 's1', pathId: 'p1', code: 'MATH', name: 'رياضيات' }],
      skills: [{ id: 'sk1', subjectId: 's1', kind: 'main', name: 'مهارة' }],
    },
  }));
  await page.route('**/api/v1/questions?*', route => {
    questionQueries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { items: [{ id: 'q1', text: 'سؤال 1', currentVersion: 1, workflowStatus: 'approved' }], page: 1, limit: 50, hasMore: false } });
  });
  await page.route('**/api/v1/assessments?*', route => {
    const params = new URL(route.request().url()).searchParams;
    assessmentQueries.push(params);
    return route.fulfill({
      json: {
        items: params.has('schoolId')
          ? []
          : [{ id: 't-assess-1', code: 'TCH-1', title: 'اختبار معلم صفي', kind: 'normal', workflowStatus: 'approved', isPublished: true }],
      },
    });
  });
  await page.route('**/api/v1/assessments/t-assess-1/assignments', route => {
    savedAssignmentBody = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: {} });
  });

  await page.goto('/tests/e2e/fixtures/supervisor-assignment.html');
  await expect(page.getByText('اختبار معلم صفي')).toBeVisible();
  expect(assessmentQueries.length).toBeGreaterThan(0);
  expect(assessmentQueries.every(p => !p.has('schoolId'))).toBe(true);

  await page.reload();
  await expect(page.getByText('اختبار معلم صفي')).toBeVisible();
  expect(assessmentQueries.every(p => !p.has('schoolId'))).toBe(true);

  // Open compose modal and confirm questions picker also omits schoolId in teacher mode
  await page.getByRole('button', { name: 'إنشاء اختبار جديد' }).click();
  await page.getByRole('button', { name: /إنشاء بالمواصفات من بنك الأسئلة المعتمد/ }).click();
  await expect.poll(() => questionQueries.length).toBeGreaterThan(0);
  expect(questionQueries.every(p => !p.has('schoolId'))).toBe(true);
  await page.getByRole('button', { name: 'إلغاء' }).click();

  // Assign with today's YYYY-MM-DD dueDate and verify closesAt > opensAt
  await page.getByText('توجيه / إعدادات').first().click();
  await page.getByLabel('الفصل الأول').check();
  const now = new Date();
  const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await page.locator('input[type="date"]').fill(todayLocal);
  await page.getByRole('button', { name: 'حفظ التكليف للطلاب' }).click();
  await expect(page.getByText('تم حفظ تكليف اختبار', { exact: false })).toBeVisible();
  expect(new Date(savedAssignmentBody.closesAt).getTime()).toBeGreaterThan(new Date(savedAssignmentBody.opensAt).getTime());
});
