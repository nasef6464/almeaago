import { expect, test, type Page, type Route } from '@playwright/test';

const adminUser = {
  id: 'admin-1',
  email: 'admin@example.com',
  name: 'مدير المنصة',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'admin',
  roles: ['admin'],
};

const teacherUser = {
  id: 'teacher-1',
  email: 'teacher@example.com',
  name: 'معلم المدرسة',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'teacher',
  roles: ['teacher'],
};

const taxonomy = {
  paths: [{ id: 'path-1', code: 'QDR', name: 'القدرات', description: '', sortOrder: 1 }],
  subjects: [{ id: 'subject-1', pathId: 'path-1', code: 'QNT', name: 'الكمي', sortOrder: 1 }],
  skills: [{ id: 'skill-1', subjectId: 'subject-1', code: 'NUM', name: 'الأعداد', description: '', kind: 'main', sortOrder: 1 }],
  levels: [],
};

const courseSummary = {
  id: 'course-1',
  pathId: 'path-1',
  subjectId: 'subject-1',
  title: 'أساسيات الكمي',
  instructorName: 'فريق المنصة',
  durationMinutes: 120,
  level: 'beginner',
  ownerType: 'platform',
  ownerUserId: '',
  ownerSchoolId: '',
  assignedTeacherId: '',
  workflowStatus: 'draft',
  isVisible: false,
  isPublished: false,
  revision: 3,
  updatedAt: '2026-09-25T12:00:00Z',
};

const lessonSummary = {
  id: 'lesson-1',
  pathId: 'path-1',
  subjectId: 'subject-1',
  title: 'مدخل إلى الأعداد',
  type: 'video',
  durationSeconds: 600,
  ownerType: 'platform',
  ownerUserId: '',
  ownerSchoolId: '',
  assignedTeacherId: '',
  workflowStatus: 'draft',
  isVisible: true,
  isLocked: false,
  revision: 2,
  updatedAt: '2026-09-25T12:00:00Z',
};

const librarySummary = {
  id: 'library-1',
  pathId: 'path-1',
  subjectId: 'subject-1',
  title: 'ملخص الأعداد',
  type: 'link',
  ownerType: 'platform',
  ownerUserId: '',
  ownerSchoolId: '',
  assignedTeacherId: '',
  workflowStatus: 'draft',
  isVisible: true,
  isLocked: false,
  revision: 1,
  updatedAt: '2026-09-25T12:00:00Z',
};

const foundationSummary = {
  id: 'topic-1',
  pathId: 'path-1',
  subjectId: 'subject-1',
  parentTopicId: '',
  code: 'FOUND-NUM',
  title: 'تأسيس الأعداد',
  sortOrder: 1,
  status: 'active',
  isVisible: true,
  isLocked: false,
  revision: 1,
  updatedAt: '2026-09-25T12:00:00Z',
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

async function mockContentAPI(page: Page, user = adminUser) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-test' }));

  await page.route('**/api/v1/taxonomy/bootstrap**', (route) => {
    const url = new URL(route.request().url());
    return json(route, url.searchParams.get('phase') === 'core'
      ? { paths: taxonomy.paths, subjects: taxonomy.subjects }
      : taxonomy);
  });

  await page.route('**/api/v1/courses**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (route.request().method() === 'GET' && path === '/api/v1/courses') {
      return json(route, { items: [courseSummary], page: 1, limit: 50, hasMore: false });
    }
    if (route.request().method() === 'GET' && path === '/api/v1/courses/course-1') {
      return json(route, {
        course: {
          ...courseSummary,
          description: 'دورة تأسيسية',
          createdBy: 'admin-1',
          approvedBy: '',
          approvedAt: null,
          reviewerNotes: '',
          revenueSharePercentage: null,
          publishedBy: '',
          publishedAt: null,
          dripContentEnabled: false,
          certificateEnabled: true,
          thumbnailAssetId: '',
          presentation: {},
          skillIds: ['skill-1'],
          createdAt: '2026-09-25T10:00:00Z',
        },
      });
    }
    if (route.request().method() === 'GET' && path === '/api/v1/courses/course-1/modules') {
      return json(route, {
        modules: [{
          id: 'module-1',
          courseId: 'course-1',
          title: 'الوحدة الأولى',
          description: '',
          sortOrder: 1,
          status: 'active',
          lessons: [{ lessonId: 'lesson-1', sortOrder: 1, isPreview: true }],
          createdAt: '2026-09-25T10:00:00Z',
          updatedAt: '2026-09-25T10:00:00Z',
        }],
      });
    }
    return json(route, { course: courseSummary });
  });

  await page.route('**/api/v1/lessons**', (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/lessons') {
      return json(route, { items: [lessonSummary], page: 1, limit: 50, hasMore: false });
    }
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/lessons/lesson-1') {
      return json(route, {
        lesson: {
          ...lessonSummary,
          description: 'درس فيديو',
          contentText: '',
          videoUrl: 'https://example.com/video',
          videoSource: 'youtube',
          meetingUrl: '',
          meetingAt: null,
          recordingUrl: '',
          joinInstructions: '',
          showRecording: false,
          createdBy: 'admin-1',
          approvedBy: '',
          approvedAt: null,
          reviewerNotes: '',
          revenueSharePercentage: null,
          skillIds: ['skill-1'],
          assetIds: [],
          createdAt: '2026-09-25T10:00:00Z',
        },
      });
    }
    return json(route, { lesson: lessonSummary });
  });

  await page.route('**/api/v1/library**', (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/library') {
      return json(route, { items: [librarySummary], page: 1, limit: 50, hasMore: false });
    }
    return json(route, { item: { ...librarySummary, description: '', externalUrl: 'https://example.com', createdBy: 'admin-1', approvedBy: '', approvedAt: null, reviewerNotes: '', revenueSharePercentage: null, skillIds: ['skill-1'], primaryAssetId: '', createdAt: '2026-09-25T10:00:00Z' } });
  });

  await page.route('**/api/v1/foundation/topics**', (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/foundation/topics') {
      return json(route, { items: [foundationSummary], page: 1, limit: 50, hasMore: false });
    }
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/foundation/topics/topic-1/placements') {
      return json(route, { placements: { lessons: [{ lessonId: 'lesson-1', sortOrder: 1 }], libraryItems: [{ libraryItemId: 'library-1', sortOrder: 1 }] } });
    }
    return json(route, { topic: { ...foundationSummary, description: '', createdBy: 'admin-1', skillIds: ['skill-1'], createdAt: '2026-09-25T10:00:00Z' } });
  });
}

test('admin content desktop renders bounded management and curriculum builder', async ({ page }) => {
  await mockContentAPI(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/admin-dashboard/content');

  await expect(page.getByRole('heading', { name: 'لوحة الإدارة' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'إدارة المحتوى التعليمي' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'إدارة المحتوى التعليمي' })).toBeVisible();
  await expect(page.getByText('أساسيات الكمي')).toBeVisible();
  await expect(page.getByRole('button', { name: 'الدورات' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'التأسيس' })).toBeVisible();

  await page.getByRole('button', { name: 'تعديل / المنهج' }).click();
  await expect(page.getByRole('heading', { name: 'تعديل الدورة (Master Builder)' })).toBeVisible();
  await expect(page.getByText('أساسيات الكمي')).toBeVisible();
  await expect(page.locator('input[value="الوحدة الأولى"]')).toBeVisible();
  await expect(page.getByText('مدخل إلى الأعداد')).toBeVisible();

  await page.screenshot({ path: 'test-results/content-desktop.png', fullPage: true });
});

test('admin content mobile keeps core actions reachable', async ({ page }) => {
  await mockContentAPI(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin-dashboard/content');

  await expect(page.getByRole('heading', { name: 'إدارة المحتوى التعليمي' })).toBeVisible();
  await page.getByRole('button', { name: 'الدروس' }).click();
  await expect(page.getByText('مدخل إلى الأعداد')).toBeVisible();
  await page.getByRole('button', { name: 'إضافة درس جديد' }).click();
  await expect(page.getByText('منشئ الدروس الموحد')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'إضافة درس جديد' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'إغلاق منشئ الدرس' })).toBeVisible();

  await page.screenshot({ path: 'test-results/content-mobile.png', fullPage: true });
});

test('teacher does not issue a broad content list before exact scope selection', async ({ page }) => {
  let courseListRequests = 0;
  await mockContentAPI(page, teacherUser);
  await page.route('**/api/v1/courses**', (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'GET' && url.pathname === '/api/v1/courses') {
      courseListRequests += 1;
      return json(route, { items: [courseSummary], page: 1, limit: 50, hasMore: false });
    }
    return json(route, { course: courseSummary });
  });

  await page.goto('/admin-dashboard/content');
  await expect(page.getByText(/اختر المسار ثم المادة/)).toBeVisible();
  expect(courseListRequests).toBe(0);

  await page.locator('select').nth(0).selectOption('path-1');
  await page.locator('select').nth(1).selectOption('subject-1');
  await expect(page.getByText('أساسيات الكمي')).toBeVisible();
  expect(courseListRequests).toBe(1);
});


test('admin Foundation editor resolves relational lesson and library placements', async ({ page }) => {
  await mockContentAPI(page);
  await page.goto('/admin-dashboard/content');

  await page.getByRole('button', { name: 'التأسيس' }).click();
  await expect(page.getByText('تأسيس الأعداد')).toBeVisible();
  await page.getByRole('button', { name: 'تعديل / روابط' }).click();

  await expect(page.getByRole('heading', { name: 'تعديل موضوع التأسيس' })).toBeVisible();
  await expect(page.getByText('روابط التأسيس')).toBeVisible();
  await expect(page.getByText('مدخل إلى الأعداد')).toBeVisible();
  await expect(page.getByText('ملخص الأعداد')).toBeVisible();
});

test('lesson builder surfaces missing-skill and missing-content validation in the viewport', async ({ page }) => {
  await mockContentAPI(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin-dashboard/content');
  await page.getByRole('button', { name: 'الدروس' }).click();
  await page.getByRole('button', { name: 'إضافة درس جديد' }).click();
  const editor = page.getByRole('heading', { name: 'إضافة درس جديد' }).locator('xpath=ancestor::form');
  await editor.getByLabel('المسار *').selectOption('path-1');
  await editor.getByLabel('المادة *').selectOption('');
  await expect(editor.getByText('اختر المادة أولًا لعرض المهارات المتاحة.')).toBeVisible();
  await editor.getByLabel('المادة *').selectOption('subject-1');
  await editor.getByLabel('عنوان الدرس *').fill('درس تحقق المهارات');
  await editor.getByLabel('رابط الفيديو').fill('https://youtu.be/validation');
  await editor.getByRole('button', { name: 'حفظ كمسودة' }).click();
  await expect(editor.getByRole('alert').filter({ hasText: 'أكمل المسار والمادة والعنوان ومهارة واحدة على الأقل.' })).toBeInViewport();
  await editor.getByRole('checkbox', { name: 'الأعداد' }).check();
  await editor.getByLabel('نوع الدرس').selectOption('text');
  await editor.getByRole('button', { name: 'حفظ كمسودة' }).click();
  await expect(editor.getByRole('alert').filter({ hasText: 'هذا النوع يحتاج محتوى نصيًا قبل الحفظ.' })).toBeInViewport();
});

for (const width of [390, 820, 1440]) {
  test(`interactive checkpoint authoring rejects unsupported sources and invalid timing at ${width}px`, async ({ page }) => {
    await mockContentAPI(page);
    const bankQuestion = { id: 'bank-1', questionCode: 'BANK-1', ownerType: 'platform', ownerId: '', workflowStatus: 'approved', pathId: 'path-1', subjectId: 'subject-1', type: 'mcq', text: 'ما ناتج 2 + 2؟', difficulty: 'easy', currentVersion: 1 };
    let bankListCalls = 0;
    let detailVersion = 2;
    await page.route('**/api/v1/questions**', (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/v1/questions') {
        bankListCalls++;
        expect(url.searchParams.get('pathId')).toBe('path-1');
        expect(url.searchParams.get('subjectId')).toBe('subject-1');
        expect(url.searchParams.get('workflowStatus')).toBe('approved');
        return json(route, { items: [bankQuestion, { ...bankQuestion, id: 'private-1', questionCode: 'PRIVATE', ownerType: 'school', ownerId: 'school-1' }], page: 1, limit: 15, hasMore: false });
      }
      if (url.pathname === '/api/v1/questions/bank-1') return json(route, { question: { ...bankQuestion, version: detailVersion, options: ['4', '5', '6', '7'].map((text, index) => ({ text, index, assetId: '' })) } });
      return route.fallback();
    });
    const writes: Record<string, unknown>[] = [];
    await page.route('**/api/v1/lessons', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const data = route.request().postDataJSON() as Record<string, unknown>;
      writes.push(data);
      return json(route, { lesson: { ...lessonSummary, ...data, id: 'checkpoint-lesson', revision: 1 } }, 201);
    });
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/admin-dashboard/content');
    await page.getByRole('button', { name: 'الدروس' }).click();
    await page.getByRole('button', { name: 'إضافة درس جديد' }).click();
    const editor = page.getByRole('heading', { name: 'إضافة درس جديد' }).locator('xpath=ancestor::form');
    await editor.getByLabel('المسار *').selectOption('path-1');
    await editor.getByLabel('المادة *').selectOption('subject-1');
    await editor.getByLabel('عنوان الدرس *').fill('درس تفاعلي');
    await editor.getByRole('checkbox', { name: 'الأعداد' }).check();
    await editor.getByLabel('المدة بالثواني').fill('40');
    // Deliberately mislabeled as YouTube: validity follows the actual URL.
    await editor.getByLabel('رابط الفيديو').fill('https://vimeo.com/12345');
    await expect(editor.getByRole('button', { name: 'إضافة سؤال يدوي' })).toHaveCount(0);
    await editor.getByRole('button', { name: 'اختيار من بنك الأسئلة' }).click();
    const picker = page.getByRole('dialog', { name: 'منتقي أسئلة الفيديو' });
    await expect(picker.getByText('BANK-1', { exact: true })).toBeVisible();
    await expect(picker.getByText('PRIVATE', { exact: true })).toHaveCount(0);
    await picker.getByText('BANK-1', { exact: true }).click();
    await picker.getByRole('button', { name: 'تأكيد الإدراج' }).click();
    await expect(picker.getByText('تغير إصدار السؤال المعتمد.', { exact: false })).toBeVisible();
    expect(writes).toHaveLength(0);
    await picker.getByRole('button', { name: 'إغلاق المنتقي' }).click();
    bankQuestion.currentVersion = detailVersion;
    await editor.getByRole('button', { name: 'اختيار من بنك الأسئلة' }).click();
    await expect(picker.getByText('BANK-1', { exact: true })).toBeVisible();
    await picker.getByText('BANK-1', { exact: true }).click();
    await picker.getByRole('button', { name: 'تأكيد الإدراج' }).click();
    await expect(editor.getByText('من بنك الأسئلة، الإصدار المختار 2')).toBeVisible();
    expect(bankListCalls).toBeGreaterThan(0);
    await editor.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect(editor.getByRole('alert').filter({ hasText: 'مصدر الفيديو الحالي لا يدعم الأسئلة التفاعلية' })).toBeInViewport();
    expect(writes).toHaveLength(0);
    await editor.getByLabel('رابط الفيديو').fill('https://youtu.be/abcDE1234_-');
    await editor.getByLabel('المدة بالثواني').fill('20');
    await editor.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect(editor.getByRole('alert').filter({ hasText: 'حدد توقيتًا صحيحًا قبل نهاية الفيديو' })).toBeInViewport();
    expect(writes).toHaveLength(0);
    await editor.getByLabel('المدة بالثواني').fill('40');
    await expect(editor.getByPlaceholder('اكتب نص السؤال الذي سيظهر للطالب في هذا التوقيت...')).toHaveCount(0);
    await editor.getByRole('button', { name: 'حفظ كمسودة' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0].videoUrl).toBe('https://youtu.be/abcDE1234_-');
    const content = JSON.parse(String(writes[0].contentText));
    expect(content.interactiveQuestions).toHaveLength(1);
    expect(content.interactiveQuestions[0].inlineQuestion).not.toHaveProperty('correctOptionIndex');
    expect(content.interactiveQuestions[0].sourceQuestionVersion).toBe(2);
    expect(content.interactiveQuestions[0]).toMatchObject({
      timestamp: 30, mustPass: true, sourceQuestionId: 'bank-1', inlineQuestion: { options: ['4', '5', '6', '7'] },
    });
  });
}
