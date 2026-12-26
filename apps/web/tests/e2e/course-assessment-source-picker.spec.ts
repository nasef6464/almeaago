import { expect, test } from '@playwright/test';

test('course assessment picker searches beyond 100, rejects stale scope and refreshes after save', async ({ page }) => {
  test.setTimeout(120_000);
  const oldSubject = 'sub-1';
  const newSubject = 'sub-2';
  let course = { id: 'course-1', pathId: 'path-1', subjectId: oldSubject, title: 'دورة تجريبية', description: '', instructorName: 'مدرب', durationMinutes: 30, level: 'beginner', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', revenueSharePercentage: 0, workflowStatus: 'draft', revision: 1, isVisible: true, isPublished: false, dripContentEnabled: false, certificateEnabled: false, thumbnailAssetId: '', presentation: {}, skillIds: ['skill-1'] };
  const queries: Array<{ subject: string | null; page: number; search: string }> = [];
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', route => route.fulfill({ json: {
    paths: [{ id: 'path-1', code: 'p', name: 'مسار' }],
    subjects: [{ id: oldSubject, pathId: 'path-1', code: 's1', name: 'مادة أولى' }, { id: newSubject, pathId: 'path-1', code: 's2', name: 'مادة ثانية' }],
    skills: [{ id: 'skill-1', subjectId: oldSubject, code: 'k1', name: 'مهارة أولى' }, { id: 'skill-2', subjectId: newSubject, code: 'k2', name: 'مهارة ثانية' }],
  } }));
  await page.route('**/api/v1/courses/course-1/modules', route => route.fulfill({ json: { modules: [] } }));
  await page.route('**/api/v1/lessons?*', route => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.route('**/api/v1/courses/course-1', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { course } });
    course = { ...course, ...route.request().postDataJSON(), revision: course.revision + 1 };
    return route.fulfill({ json: { course } });
  });
  const row = (id: string, title: string, subjectId: string, published = true) => ({
    id, title, subjectId, pathId: 'path-1', code: id, kind: 'normal',
    workflowStatus: 'approved', isPublished: published, isVisible: true,
  });
  await page.route('**/api/v1/assessments?*', route => {
    const q = new URL(route.request().url()).searchParams;
    const subject = q.get('subjectId');
    const number = Number(q.get('page'));
    const search = q.get('search') || '';
    queries.push({ subject, page: number, search });
    expect(q.get('pathId')).toBe('path-1');
    expect(q.get('workflowStatus')).toBe('approved');
    expect(q.get('limit')).toBe('50');
    if (subject === newSubject) return route.fulfill({ json: { items: [row('new', 'اختبار المادة الجديدة', newSubject), row('old', 'اختبار المادة القديمة', oldSubject)], page: number, limit: 50, hasMore: false } });
    if (search) return route.fulfill({ json: { items: [row('searched', 'اختبار نتيجة البحث', oldSubject), row('unpublished', 'اختبار غير منشور', oldSubject, false)], page: number, limit: 50, hasMore: false } });
    const items = Array.from({ length: 50 }, (_, index) => {
      const n = (number - 1) * 50 + index + 1;
      return row('a-' + n, 'اختبار رقم ' + n, oldSubject);
    });
    return route.fulfill({ json: { items, page: number, limit: 50, hasMore: number < 3 } });
  });

  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await page.getByRole('button', { name: /الاختبارات المرتبطة/ }).click();
  const select = page.getByRole('combobox', { name: 'اختبار الدورة' });
  await expect(select.locator('option[value="a-1"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'الاختبارات التالية' }).click();
  await expect(select.locator('option[value="a-51"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'الاختبارات التالية' }).click();
  await expect(select.locator('option[value="a-101"]')).toHaveCount(1);
  await expect(select.locator('option[value="a-1"]')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'البحث في الاختبارات المعتمدة' }).fill('نتيجة البحث');
  await expect(select.locator('option[value="searched"]')).toHaveCount(1);
  await expect(select.locator('option[value="unpublished"]')).toHaveCount(0);
  expect(queries).toContainEqual({ subject: oldSubject, page: 1, search: 'نتيجة البحث' });

  await page.getByRole('button', { name: 'إعدادات الدورة' }).click();
  await page.getByLabel('المادة *').selectOption(newSubject);
  await page.getByLabel('مهارة ثانية').check();
  await page.getByRole('button', { name: 'حفظ الإعدادات' }).click();
  await expect(page.getByText('تم حفظ إعدادات الدورة.')).toBeVisible();
  await page.getByRole('button', { name: /الاختبارات المرتبطة/ }).click();
  await expect(select.locator('option[value="new"]')).toHaveCount(1);
  await expect(select.locator('option[value="old"]')).toHaveCount(0);
  await expect(select.locator('option[value="searched"]')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'البحث في الاختبارات المعتمدة' })).toHaveValue('');
  expect(queries).toContainEqual({ subject: newSubject, page: 1, search: '' });
});
