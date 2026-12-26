import { expect, test } from '@playwright/test';

test('creates one scoped lesson, safely retries separate placement, and recovers an acknowledged lesson after reload', async ({ page }) => {
  test.setTimeout(120_000);
  let course = { id: 'course-1', pathId: 'path-1', subjectId: 'sub-1', title: 'الدورة', description: '', instructorName: '', durationMinutes: 0, level: 'beginner', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', workflowStatus: 'draft', revision: 1, isVisible: true, isPublished: false, presentation: {}, skillIds: ['skill-1'] };
  const module = { id: 'm1', courseId: course.id, title: 'القسم الأول', description: '', status: 'active', sortOrder: 1, lessons: [] as Array<{ lessonId: string; lessonTitle: string; sortOrder: number; isPreview: boolean }> };
  let saved: Record<string, unknown> | null = null;
  let creates = 0;
  let attempts = 0;
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', route => route.fulfill({ json: { paths: [{ id: 'path-1', name: 'مسار' }], subjects: [{ id: 'sub-1', pathId: 'path-1', name: 'مادة' }], skills: [{ id: 'skill-1', subjectId: 'sub-1', name: 'مهارة' }] } }));
  await page.route('**/api/v1/courses/course-1', route => route.fulfill({ json: { course } }));
  await page.route('**/api/v1/courses/course-1/modules', route => route.fulfill({ json: { modules: [module] } }));
  await page.route('**/api/v1/lessons?*', route => route.fulfill({ json: { items: saved ? [saved] : [], hasMore: false } }));
  await page.route('**/api/v1/assessments?*', route => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.route('**/api/v1/lessons', route => {
    expect(route.request().method()).toBe('POST');
    creates++;
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ pathId: 'path-1', subjectId: 'sub-1', type: 'text', title: 'درس جديد محفوظ', contentText: 'محتوى نصي تجريبي', skillIds: ['skill-1'] });
    saved = { ...body, id: 'new-lesson', revision: 1, workflowStatus: 'draft', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', updatedAt: '2026-12-25T00:00:00Z' };
    return route.fulfill({ status: 201, json: { lesson: saved } });
  });
  await page.route('**/api/v1/lessons/new-lesson', route => route.fulfill({ json: { lesson: saved } }));
  await page.route('**/api/v1/courses/course-1/modules/m1/lessons/new-lesson', route => {
    attempts++;
    expect(route.request().method()).toBe('PUT');
    expect(route.request().postDataJSON()).toMatchObject({ expectedRevision: course.revision, sortOrder: 1, isPreview: false });
    if (attempts === 1) {
      // Another author changed the parent revision while our lesson was saved.
      course = { ...course, revision: 2 };
      return route.fulfill({ status: 409, json: { message: 'revision conflict' } });
    }
    module.lessons.push({ lessonId: 'new-lesson', lessonTitle: 'درس جديد محفوظ', sortOrder: 1, isPreview: false });
    course = { ...course, revision: 3 };
    // Simulate a committed write with a lost response. The next retry must
    // recognize the existing placement without sending another PUT or POST.
    return route.fulfill({ status: 503, json: { message: 'response unavailable' } });
  });
  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await page.getByRole('button', { name: 'إنشاء درس جديد في القسم الأول' }).click();
  await expect(page.getByLabel('المسار *')).toHaveValue('path-1');
  await expect(page.getByLabel('المسار *')).toBeDisabled();
  await expect(page.getByLabel('المادة *')).toHaveValue('sub-1');
  await expect(page.getByLabel('المادة *')).toBeDisabled();
  await page.getByLabel('عنوان الدرس *').fill('درس جديد محفوظ');
  await page.getByLabel('نوع الدرس').selectOption('text');
  await page.getByLabel('المحتوى النصي *').fill('محتوى نصي تجريبي');
  await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
  await expect(page.getByText('الدرس المحفوظ: درس جديد محفوظ • القسم: القسم الأول')).toBeVisible();
  expect(creates).toBe(1);
  await page.getByRole('button', { name: 'ربط الدرس المحفوظ بالقسم' }).click();
  await expect(page.getByText(/الدرس محفوظ بالفعل، وتعذر تأكيد ربطه/)).toBeVisible();
  await page.getByRole('button', { name: 'ربط الدرس المحفوظ بالقسم' }).click();
  await expect(page.getByText(/الدرس محفوظ بالفعل، وتعذر تأكيد ربطه/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('الدرس المحفوظ: درس جديد محفوظ • القسم: القسم الأول')).toBeVisible();
  await page.getByRole('button', { name: 'ربط الدرس المحفوظ بالقسم' }).click();
  await expect(page.getByText('تم ربط الدرس المحفوظ بالقسم بنجاح.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ربط الدرس المحفوظ بالقسم' })).toHaveCount(0);
  await expect(page.getByText('درس جديد محفوظ', { exact: true })).toBeVisible();
  expect(creates).toBe(1);
  expect(attempts).toBe(2);
  expect(module.lessons).toHaveLength(1);
});

const creationFixture = { pathId: 'path-1', subjectId: 'sub-1', type: 'text', title: 'درس لم يصل تأكيده', contentText: 'محتوى للاختبار', skillIds: ['skill-1'] };
async function setupCreation(page: import('@playwright/test').Page) {
  const course = { id: 'course-1', pathId: 'path-1', subjectId: 'sub-1', title: 'دورة اختبار', description: '', instructorName: '', durationMinutes: 0, level: 'beginner', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', workflowStatus: 'draft', revision: 1, isVisible: true, isPublished: false, presentation: {}, skillIds: ['skill-1'] };
  const module = { id: 'm1', courseId: course.id, title: 'القسم الأول', description: '', status: 'active', sortOrder: 1, lessons: [] as Array<{ lessonId: string; lessonTitle: string; sortOrder: number; isPreview: boolean }> };
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', route => route.fulfill({ json: { paths: [{ id: 'path-1', name: 'مسار' }], subjects: [{ id: 'sub-1', pathId: 'path-1', name: 'مادة' }], skills: [{ id: 'skill-1', subjectId: 'sub-1', name: 'مهارة' }] } }));
  await page.route('**/api/v1/courses/course-1', route => route.fulfill({ json: { course } }));
  await page.route('**/api/v1/courses/course-1/modules', route => route.fulfill({ json: { modules: [module] } }));
  await page.route('**/api/v1/assessments?*', route => route.fulfill({ json: { items: [], hasMore: false } }));
  return { course, module };
}
async function fillNewLesson(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'إنشاء درس جديد في القسم الأول' }).click();
  await page.getByLabel('عنوان الدرس *').fill(creationFixture.title);
  await page.getByLabel('نوع الدرس').selectOption('text');
  await page.getByLabel('المحتوى النصي *').fill(creationFixture.contentText);
}
for (const result of ['network-loss', '503', 'malformed-201'] as const) {
test(`lost create response (${result}) blocks a second POST across reload until the author confirms a scoped persisted lesson`, async ({ page }) => {
  const { course, module } = await setupCreation(page);
  let saved: Record<string, unknown> | null = null;
  let creates = 0, placementWrites = 0;
  let scopedReads = 0;
  await page.route('**/api/v1/lessons?*', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('search')) {
      scopedReads++;
      expect(params.get('pathId')).toBe(creationFixture.pathId);
      expect(params.get('subjectId')).toBe(creationFixture.subjectId);
      expect(params.get('search')).toBe(creationFixture.title);
    }
    return route.fulfill({ json: { items: saved ? [saved, {...saved,id:'foreign',pathId:'other-path'}] : [], hasMore: false } });
  });
  await page.route('**/api/v1/lessons', route => {
    creates++;
    saved = { ...route.request().postDataJSON(), id: 'lost-lesson', revision: 1, workflowStatus: 'draft', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', createdBy: 'fixture-admin', createdAt: '2026-12-26T00:00:00Z', updatedAt:'2026-12-26T00:00:00Z' };
    // The write persisted but the response never reached the browser.
    if (result === '503') return route.fulfill({ status: 503, json: { message: 'response unavailable' } });
    if (result === 'malformed-201') return route.fulfill({ status: 201, json: { lesson: null } });
    return route.abort('failed');
  });
  await page.route('**/api/v1/lessons/lost-lesson', route => route.fulfill({ json: { lesson: saved } }));
  await page.route('**/api/v1/courses/course-1/modules/m1/lessons/lost-lesson', route => {
    placementWrites++;
    module.lessons.push({lessonId:'lost-lesson',lessonTitle:creationFixture.title,sortOrder:1,isPreview:false});
    course.revision++;
    return route.fulfill({ json: { courseRevision: course.revision } });
  });
  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await fillNewLesson(page);
  await page.getByRole('button', { name:'حفظ كمسودة' }).click();
  await expect(page.getByRole('alert')).toContainText('تعذر تأكيد إنشاء الدرس');
  await expect(page.getByRole('button', { name:'حفظ كمسودة' })).toBeDisabled();
  await expect(page.getByLabel('عنوان الدرس *')).toHaveValue(creationFixture.title);
  expect(creates).toBe(1);
  await page.reload();
  await expect(page.getByText(/نتيجة إنشاء الدرس غير مؤكدة/)).toBeVisible();
  await expect(page.getByRole('button', { name:'إنشاء درس جديد في القسم الأول' })).toBeDisabled();
  await page.getByRole('button', { name:'فحص الدروس المحفوظة' }).click();
  await expect(page.getByRole('button',{name:/معاينة الدرس الموجود: درس لم يصل تأكيده/})).toHaveCount(1);
  await page.getByRole('button',{name:/معاينة الدرس الموجود: درس لم يصل تأكيده/}).click();
  await expect(page.getByText('معاينة الدرس الموجود: درس لم يصل تأكيده', {exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'هذا هو الدرس الذي أنشأته'})).toBeEnabled();
  await page.getByRole('button',{name:'هذا هو الدرس الذي أنشأته'}).click();
  await expect(page.getByText(/الدرس المحفوظ: درس لم يصل تأكيده/)).toBeVisible();
  await page.getByRole('button',{name:'ربط الدرس المحفوظ بالقسم'}).click();
  await expect(page.getByText('تم ربط الدرس المحفوظ بالقسم بنجاح.')).toBeVisible();
  expect(creates).toBe(1); expect(placementWrites).toBe(1); expect(scopedReads).toBeGreaterThan(0);
});
}
test('a definitive create validation error keeps the form editable without an uncertain journal', async ({ page }) => {
  await setupCreation(page);
  await page.route('**/api/v1/lessons?*', route => route.fulfill({json:{items:[],hasMore:false}}));
  let creates=0;
  await page.route('**/api/v1/lessons', route => {
    creates++;
    return route.fulfill({status:400,json:{message:'تحقق من بيانات الدرس'}});
  });
  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await fillNewLesson(page);
  await page.getByRole('button',{name:'حفظ كمسودة'}).click();
  await expect(page.getByRole('alert')).toContainText('تحقق من بيانات الدرس');
  await expect(page.getByLabel('عنوان الدرس *')).toBeEnabled();
  await page.getByLabel('عنوان الدرس *').fill('درس مصحح');
  await expect(page.getByRole('button',{name:'حفظ كمسودة'})).toBeEnabled();
  await page.getByRole('button',{name:'حفظ كمسودة'}).click();
  await expect.poll(()=>creates).toBe(2);
  // The request count only proves dispatch, not that the client received
  // the definitive rejection and cleared its uncertain-create journal.
  // Reloading before that point must remain conservative.
  await expect(page.getByRole('alert')).toContainText('تحقق من بيانات الدرس');
  await expect(page.getByRole('button',{name:'حفظ كمسودة'})).toBeEnabled();
  await page.reload();
  await expect(page.getByRole('button',{name:'إنشاء درس جديد في القسم الأول'})).toBeEnabled();
  await expect(page.getByText(/نتيجة إنشاء الدرس غير مؤكدة/)).toHaveCount(0);
});

test('an uncommitted create is abandoned only after a complete scoped search and explicit acknowledgement', async ({ page }) => {
  await setupCreation(page);
  let creates = 0, reads = 0;
  let searchState: 'error' | 'truncated' | 'empty' = 'error';
  const abandon = page.getByRole('button', { name: 'أقرّ بالمخاطرة وأترك المحاولة السابقة' });
  await page.route('**/api/v1/lessons?*', route => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('search')) {
      reads++;
      expect(params.get('pathId')).toBe(creationFixture.pathId);
      expect(params.get('subjectId')).toBe(creationFixture.subjectId);
      expect(params.get('search')).toBe(creationFixture.title);
      if (searchState === 'error') return route.fulfill({ status: 503, json: { message: 'search unavailable' } });
      if (searchState === 'truncated') return route.fulfill({ json: { items: [], hasMore: true } });
    }
    return route.fulfill({ json: { items: [], hasMore: false } });
  });
  await page.route('**/api/v1/lessons', route => {
    creates++;
    if (creates === 1) return route.abort('failed'); // No write committed.
    return route.fulfill({ status: 201, json: { lesson: { ...route.request().postDataJSON(), id: 'second-lesson', revision: 1, workflowStatus: 'draft', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', updatedAt: '2026-12-26T00:00:00Z' } } });
  });
  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await fillNewLesson(page);
  await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
  await expect(page.getByRole('alert')).toContainText('تعذر تأكيد إنشاء الدرس');
  await page.reload();
  await page.getByRole('button', { name: 'فحص الدروس المحفوظة' }).click();
  await expect(page.getByRole('alert')).toContainText('search unavailable');
  await expect(abandon).toHaveCount(0);
  searchState = 'truncated';
  await page.getByRole('button', { name: 'فحص الدروس المحفوظة' }).click();
  await expect(page.getByText(/لم تُفحص كل النتائج/)).toBeVisible();
  await expect(abandon).toHaveCount(0);
  searchState = 'empty';
  await page.getByRole('button', { name: 'فحص الدروس المحفوظة' }).click();
  await expect(abandon).toBeEnabled();
  await expect(page.getByText(/قد يكتمل الطلب السابق لاحقًا/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'إنشاء درس جديد في القسم الأول' })).toBeDisabled();
  expect(creates).toBe(1);
  await abandon.click();
  await expect(page.getByText(/لم يُؤكد حفظ المحاولة السابقة/)).toBeVisible();
  await expect(page.getByText(/الدرس المحفوظ:/)).toHaveCount(0);
  expect(creates).toBe(1);
  await page.reload();
  await expect(page.getByText(/نتيجة إنشاء الدرس غير مؤكدة/)).toHaveCount(0);
  await fillNewLesson(page);
  await page.getByRole('button', { name: 'حفظ كمسودة' }).click();
  await expect(page.getByText(/الدرس المحفوظ: درس لم يصل تأكيده/)).toBeVisible();
  expect(creates).toBe(2);
  expect(reads).toBeGreaterThanOrEqual(5);
});
