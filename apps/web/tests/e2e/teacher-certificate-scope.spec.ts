import { expect, test } from '@playwright/test';

const schools = [
  {
    schoolId: 'school-a',
    schoolName: 'مدرسة النور الأهلية',
    assignments: [
      { id: 'asg-a1', classId: 'class-a1', className: 'الصف الأول (أ)', subjectId: 'math', subjectName: 'الرياضيات' },
      { id: 'asg-a2', classId: 'class-a2', className: 'الصف الثاني (ب)', subjectId: 'math', subjectName: 'الرياضيات' },
    ],
  },
  {
    schoolId: 'school-b',
    schoolName: 'مدرسة البيان النموذجية',
    assignments: [
      { id: 'asg-b1', classId: 'class-b1', className: 'الصف الثالث (ج)', subjectId: 'math', subjectName: 'الرياضيات' },
    ],
  },
];

test('TeacherCertificateModal binds student by ID/class, resets on school switch & delayed roster, and preserves informal printable label', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: { id: 'teacher-1', name: 'أ. سالم الشهري', email: 'salem@example.invalid', roles: ['teacher'] },
        csrfToken: 'csrf-cert',
      }),
    }),
  );

  await page.route('**/api/v1/schools/teacher-workspace', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ personas: { platformTrainer: false, schoolTeacher: true }, schools }),
    }),
  );

  await page.route('**/api/v1/schools/school-a/roster*', (route) => {
    const classId = new URL(route.request().url()).searchParams.get('classId');
    const members =
      classId === 'class-a2'
        ? [{ userId: 'stu-a-2', name: 'فيصل الحربي', role: 'student', classIds: ['class-a2'] }]
        : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        members,
        pagination: { page: 1, limit: 100, total: members.length, totalPages: 1 },
      }),
    });
  });

  await page.route('**/api/v1/schools/school-b/roster*', async (route) => {
    await new Promise((r) => setTimeout(r, 400));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        members: [
          { userId: 'stu-b-1', name: 'ماجد الدوسري', role: 'student', classIds: ['class-b1'] },
        ],
        pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
      }),
    });
  });

  await page.route('**/api/v1/assessments*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }),
  );
  await page.route('**/api/v1/learning/evidence*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        source: 'school_assessment',
        subjectId: 'math',
        days: 30,
        policy: { minimumAnswers: 5, supportBelow: 60, readyFrom: 80 },
        coverage: 'school_scoped_students',
        total: 0,
        filteredTotal: 0,
        page: 1,
        limit: 30,
        summary: { unmeasured: 0, insufficient: 0, support: 0, developing: 0, ready: 0 },
        students: [],
      }),
    }),
  );

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/school-teacher-dashboard?schoolId=school-a');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();

  await page.getByRole('button', { name: /شهادة|إصدار شهادة/ }).first().click();

  const cert = page.locator('#printable-certificate');
  await expect(cert).toBeVisible();
  // Binds student's actual class (الصف الثاني (ب)), not assignments[0] (الصف الأول (أ))
  await expect(cert).toContainText('فيصل الحربي');
  await expect(cert).toContainText('الصف الثاني (ب)');
  await expect(cert).toContainText('مدرسة النور الأهلية');
  await expect(cert).toContainText('شهادة تقدير صفي للطباعة (غير مسجلة كشهادة رسمية برمز تحقق)');

  // Close, switch to School B (delayed roster), and verify School A student is never retained
  await page.getByRole('button', { name: 'إغلاق' }).click();
  await page.getByLabel('المدرسة الحالية').selectOption('school-b');
  await page.getByRole('button', { name: /شهادة|إصدار شهادة/ }).first().click();

  await expect(cert).not.toContainText('فيصل الحربي');
  await expect(cert).toContainText('ماجد الدوسري');
  await expect(cert).toContainText('الصف الثالث (ج)');
  await expect(cert).toContainText('مدرسة البيان النموذجية');

  // Verify print trigger & 390px RTL overflow
  await page.evaluate(() => {
    (window as unknown as { __printed?: boolean }).__printed = false;
    window.print = () => {
      (window as unknown as { __printed?: boolean }).__printed = true;
    };
  });
  await page.getByRole('button', { name: 'طباعة الشهادة' }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed?: boolean }).__printed)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasOverflow).toBe(false);
});
