import { expect, test, type Page, type Route } from '@playwright/test';
import { fileURLToPath } from 'node:url';


const studentUser = {
  id: '018f0000-0000-7000-8000-000000000001',
  name: 'سلطان القحطاني',
  email: 'student@example.com',
  status: 'active',
  emailVerified: true,
  role: 'student',
  roles: ['student'],
  permissions: ['content:read', 'assessment:take'],
  avatarUrl: '',
};

const adminUser = {
  id: '018f0000-0000-7000-8000-000000000099',
  name: 'مدير المنصة',
  email: 'admin@almeaa.com',
  status: 'active',
  emailVerified: true,
  role: 'admin',
  roles: ['admin'],
  permissions: ['content:write', 'content:publish', 'admin:access'],
  avatarUrl: '',
};

function json(route: Route, data: unknown) {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(data),
  });
}

const mockCourseId = 'course-101';
const mockCourseData = {
  course: {
    id: mockCourseId,
    pathId: 'path-1',
    subjectId: 'sub-1',
    title: 'دورة التأسيس الشاملة في القدرات العامة',
    description: 'الدورة المعيارية الذهبية لاجتياز اختبار القدرات العامة (القسمين الكمي واللفظي) خطوة بخطوة مع تدريبات مكثفة وتجميعات حصرية.',
    instructorName: 'أ. فهد التميمي',
    durationMinutes: 180,
    level: 'beginner',
    thumbnailAssetId: 'asset-thumb-1',
    dripContentEnabled: false,
    certificateEnabled: true,
    modules: [
      {
        id: 'mod-1',
        title: 'القسم الأول: أساسيات الحساب والكسور العشرية',
        description: 'شرح مهارات العمليات الحسابية والكسور',
        sortOrder: 1,
        lessons: [
          {
            id: 'les-1',
            title: 'مقدمة واستراتيجيات الحل السريع',
            description: 'فهم معايير قياس وطرق إدارة الوقت',
            type: 'video',
            durationSeconds: 900,
            isLocked: false,
            isPreview: true,
            commerceLocked: false,
            sortOrder: 1,
          },
          {
            id: 'les-2',
            title: 'قوانين الأسس والجذور وتطبيقاتها',
            description: 'تبسيط المعادلات الأسية والجذور المربعة',
            type: 'video',
            durationSeconds: 1200,
            isLocked: false,
            isPreview: false,
            commerceLocked: false,
            sortOrder: 2,
          },
        ],
      },
      {
        id: 'mod-2',
        title: 'القسم الثاني: التناظر اللفظي واستيعاب المقروء',
        description: 'مهارات القسم اللفظي والعلاقات المنطقية',
        sortOrder: 2,
        lessons: [
          {
            id: 'les-3',
            title: 'أنماط التناظر اللفظي وكشف الفخاخ',
            description: 'تحليل دقيق لأشهر علاقات التناظر في قياس',
            type: 'video',
            durationSeconds: 1100,
            isLocked: false,
            isPreview: true,
            commerceLocked: false,
            sortOrder: 1,
          },
        ],
      },
    ],
    access: {
      allowed: true,
      configured: true,
      reason: 'enrolled',
      productId: 'prod-course-101',
      entitlementId: 'ent-1',
      entitlementSource: 'subscription',
    },
  },
};

const mockLessonDetail = {
  id: 'les-1',
  title: 'مقدمة واستراتيجيات الحل السريع',
  description: 'فهم معايير قياس وطرق إدارة الوقت',
  lessonType: 'video',
  durationSeconds: 900,
  isLocked: false,
  isPreview: true,
  commerceLocked: false,
  sortOrder: 1,
  contentText: 'أهلاً بكم في أولى جلسات التأسيس للقدرات العامة. ركز في هذه الجلسة على استراتيجيات التجريب والحل بالاستبعاد.',
  videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  videoSource: 'upload',
};

async function setupCourseMocks(page: Page, asAdmin = false) {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'almeaa-dismissed-announcement-ads',
      JSON.stringify(['ad_welcome_offer', 'ad_qudrat_launch', 'ad_nafes_banner']),
    );
    localStorage.setItem(
      'almeaa-dismissed-announcement-ads',
      JSON.stringify(['ad_welcome_offer', 'ad_qudrat_launch', 'ad_nafes_banner']),
    );
  });

  const currentUser = asAdmin ? adminUser : studentUser;
  const adminOffer = asAdmin
    ? { productId: 'offer-101', code: 'COURSE-101', status: 'active', accessMode: 'paid', priceMinor: 15000, currency: 'SAR', isVisible: true, revision: 1 }
    : undefined;

  await page.route('**/api/v1/auth/me', (route) => json(route, { user: currentUser }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-test-token' }));

  await page.route('**/api/v1/taxonomy/bootstrap*', (route) =>
    json(route, {
      paths: [
        { id: 'path-1', code: 'QUDRAT', name: 'القدرات العامة', color: 'indigo' },
        { id: 'path-2', code: 'TAHSILI', name: 'التحصيلي', color: 'emerald' },
        { id: 'path-3', code: 'NAFES', name: 'نافس', color: 'amber' },
      ],
      levels: [],
      subjects: [
        { id: 'sub-1', pathId: 'path-1', code: 'QUANT', name: 'القدرات كمي' },
        { id: 'sub-2', pathId: 'path-1', code: 'VERB', name: 'القدرات لفظي' },
      ],
      skills: [
        { id: 'skl-1', subjectId: 'sub-1', code: 'FRACTIONS', name: 'الكسور والأعداد العشرية' },
        { id: 'skl-2', subjectId: 'sub-2', code: 'ANALOGY', name: 'التناظر اللفظي' },
      ],
    }),
  );

  await page.route('**/api/v1/taxonomy/core*', (route) =>
    json(route, {
      paths: [{ id: 'path-1', code: 'QUDRAT', name: 'القدرات العامة' }],
      subjects: [
        { id: 'sub-1', pathId: 'path-1', code: 'QUANT', name: 'القدرات كمي' },
        { id: 'sub-2', pathId: 'path-1', code: 'VERB', name: 'القدرات لفظي' },
      ],
    }),
  );

  await page.route('**/api/v1/taxonomy/full*', (route) =>
    json(route, {
      paths: [{ id: 'path-1', code: 'QUDRAT', name: 'القدرات العامة' }],
      subjects: [
        { id: 'sub-1', pathId: 'path-1', code: 'QUANT', name: 'القدرات كمي' },
        { id: 'sub-2', pathId: 'path-1', code: 'VERB', name: 'القدرات لفظي' },
      ],
      skills: [
        { id: 'skl-1', subjectId: 'sub-1', code: 'FRACTIONS', name: 'الكسور والأعداد العشرية' },
        { id: 'skl-2', subjectId: 'sub-2', code: 'ANALOGY', name: 'التناظر اللفظي' },
      ],
    }),
  );

  await page.route((url) => url.pathname.includes('/learning-spaces/courses/course-101/lessons/'), (route) =>
    json(route, { lesson: mockLessonDetail }),
  );

  await page.route((url) => url.pathname.includes('/learning-spaces/courses/course-101'), (route) =>
    json(route, mockCourseData),
  );

  await page.route('**/api/v1/learning-spaces/qa?**', (route) =>
    json(route, { items: [], page: 1, limit: 30, hasMore: false }),
  );

  await page.route('**/api/v1/learning-progress/courses/summary', (route) =>
    json(route, {
      courses: [
        {
          id: mockCourseId,
          title: 'دورة التأسيس الشاملة في القدرات العامة',
          instructorName: 'أ. فهد التميمي',
          thumbnailUrl: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800',
          category: 'القدرات العامة',
          progress: 0,
          lessonsCount: 3,
          completedLessonsCount: 0,
          isEnrolled: true,
          modules: [
            {
              id: 'mod-1',
              title: 'القسم الأول: أساسيات الحساب والكسور العشرية',
              lessonsCount: 3,
              lessons: [
                { id: 'les-1', title: 'مقدمة واستراتيجيات الحل السريع', completed: false },
              ],
            },
          ],
        },
      ],
    }),
  );

  await page.route('**/api/v1/assessment-placements/available*', (route) =>
    json(route, {
      items: [
        {
          placementId: 'plc-course-1',
          assessmentId: 'asm-1',
          assessmentVersion: 1,
          title: 'اختبار تحديد المستوى القبلي',
          slot: 'course',
          pathId: 'path-1',
          subjectId: 'sub-1',
          courseId: mockCourseId,
          accessType: 'free',
          accessAllowed: true,
          canStart: true,
          attemptCount: 0,
          maxAttempts: 3,
        },
      ],
      page: 1,
      limit: 30,
      hasMore: false,
    }),
  );

  await page.route((url) => url.pathname.startsWith('/api/v1/courses'), (route) => {
    const pathname = route.request().url();
    if (pathname.includes('/courses/public')) {
      return json(route, {
        items: [
          {
            id: mockCourseId,
            title: 'دورة التأسيس الشاملة في القدرات العامة',
            instructorName: 'أ. فهد التميمي',
            thumbnailUrl: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800',
          },
        ],
      });
    }
    if (pathname.includes('/course-101/modules')) {
      return json(route, {
        modules: [
          {
            id: 'mod-1',
            courseId: mockCourseId,
            title: 'القسم الأول: أساسيات الحساب والكسور العشرية',
            sortOrder: 1,
            status: 'active',
            lessons: [{ lessonId: 'les-1', sortOrder: 1, isPreview: true }],
          },
        ],
      });
    }
    if (pathname.includes('/course-101')) {
      return json(route, {
        course: {
          id: mockCourseId,
          pathId: 'path-1',
          subjectId: 'sub-1',
          title: 'دورة التأسيس الشاملة في القدرات العامة',
          description: 'الدورة المعيارية الذهبية لاجتياز اختبار القدرات العامة خطوة بخطوة.',
          instructorName: 'أ. فهد التميمي',
          durationMinutes: 180,
          level: 'beginner',
          ownerType: 'platform',
          workflowStatus: 'approved',
          isVisible: true,
          isPublished: true,
          commerceOffer: adminOffer,
          revision: 1,
          skillIds: ['skl-1'],
          presentation: {
            price: 150,
            originalPrice: 250,
            currency: 'ر.س',
            files: [
              { id: 'f-1', title: 'حقيبة التأسيس الشاملة.pdf', size: '5.2 ميجابايت', access: 'free_preview' },
            ],
            assessments: [
              { id: 'asm-1', title: 'اختبار تحديد المستوى القبلي', phase: 'pre_course', durationMinutes: 25, questionsCount: 20, access: 'free_preview' },
            ],
          },
        },
      });
    }
    return json(route, {
      items: [
        {
          id: mockCourseId,
          pathId: 'path-1',
          subjectId: 'sub-1',
          title: 'دورة التأسيس الشاملة في القدرات العامة',
          instructorName: 'أ. فهد التميمي',
          thumbnailUrl: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800',
          durationMinutes: 180,
          level: 'beginner',
          ownerType: 'platform',
          workflowStatus: 'approved',
          isVisible: true,
          isPublished: true,
          commerceOffer: adminOffer,
          revision: 1,
          updatedAt: new Date().toISOString(),
        },
      ],
      page: 1,
      limit: 50,
      hasMore: false,
    });
  });

  await page.route((url) => url.pathname.startsWith('/api/v1/lessons'), (route) =>
    json(route, {
      items: [
        {
          id: 'les-1',
          pathId: 'path-1',
          subjectId: 'sub-1',
          title: 'مقدمة واستراتيجيات الحل السريع',
          type: 'video',
          durationSeconds: 900,
        },
      ],
      hasMore: false,
    }),
  );
}

test.describe('ALMEAA Course System Parity: Creation to Student Display', () => {
  test('course overview never treats editable metadata as verified metrics and fits small screens', async ({ page }) => {
    await setupCourseMocks(page, false);
    let presentation: Record<string, number> = { studentCount: 12, rating: 4.2, fakeStudentsCount: 987, fakeRating: 5 };
    await page.route('**/api/v1/learning-spaces/courses/course-101', route =>
      json(route, { course: { ...mockCourseData.course, presentation } }),
    );
    await page.route('**/api/v1/learning-progress/courses/course-101/completed', route =>
      json(route, { courseId: mockCourseId, completedLessonIds: ['les-1'] }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/course/course-101');
    await expect(page.getByTestId('course-audience')).toHaveText('غير متاح');
    await expect(page.getByTestId('course-rating')).toHaveText('لا تقييمات بعد');
    await expect(page.getByTestId('course-demo-stats')).toHaveCount(0);
    const unit = page.getByRole('button', { name: /القسم الأول: أساسيات الحساب/ });
    await expect(unit).toHaveAttribute('aria-expanded', 'true');
    await unit.click();
    await expect(unit).toHaveAttribute('aria-expanded', 'false');
    await unit.click();
    await expect(page.getByRole('button', { name: /مقدمة واستراتيجيات الحل السريع/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('redesigned-course-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('redesigned-course-desktop.png'), fullPage: true });
    await page.getByRole('button', { name: 'وصف الدورة' }).click();
    await expect(page.getByText('لم يضف المدرب مميزات لهذه الدورة بعد.')).toBeVisible();
    await expect(page.getByText('لم يحدد المدرب أهداف الدورة بعد.')).toBeVisible();
    expect(await page.getByText('شروحات فيديو تفاعلية بجودة عالية وتدريج منطقي.').count()).toBe(0);
    presentation = {};
    await page.reload();
    await expect(page.getByTestId('course-audience')).toHaveText('غير متاح');
    await expect(page.getByTestId('course-rating')).toHaveText('لا تقييمات بعد');
  });

  test('course player displays server-confirmed completion in the syllabus on mobile', async ({ page }) => {
    await setupCourseMocks(page, false);
    await page.route('**/api/v1/learning-progress/courses/course-101/completed', route =>
      json(route, { courseId: mockCourseId, completedLessonIds: ['les-1'] }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/course/course-101?learn=1&lesson=les-1');
    await expect(page.getByTestId('legacy-course-player')).toBeVisible();
    const toggle = page.getByRole('button', { name: 'فتح قائمة الدروس' });
    await toggle.click();
    await expect(page.getByTestId('course-player-completion')).toContainText('33%');
    await expect(page.getByRole('progressbar', { name: 'إنجاز الدورة' })).toHaveAttribute('aria-valuenow', '33');
    await expect(page.getByRole('button', { name: /مقدمة واستراتيجيات الحل السريع/ }).first()).toHaveAttribute('aria-current', 'true');
    await page.getByRole('button', { name: 'طي فهرس الدروس' }).click();
    await expect(page.getByRole('button', { name: 'فتح قائمة الدروس' })).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  });

  test('1. Student and Visitor Course View: Hero Showcase, 5 Tabs, Sticky Sidebar, and Player Transition', async ({ page }) => {
    await setupCourseMocks(page, false);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Visit /course/course-101
    await page.goto('/course/course-101', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'دورة التأسيس الشاملة في القدرات العامة', level: 1 })).toBeVisible();

    // 2. Verify Hero Showcase Card
    const heroTitle = page.getByRole('heading', { name: 'دورة التأسيس الشاملة في القدرات العامة', level: 1 });
    await expect(heroTitle).toBeVisible();
    await expect(page.getByText('جديد ومحدّث')).toBeVisible();
    await expect(page.getByText('شهادة إتمام معتمدة')).toBeVisible();
    await expect(page.getByText('أ. فهد التميمي')).toBeVisible();

    // 3. Verify Sticky Sidebar & Price
    await expect(page.getByText('تفاصيل الدورة')).toBeVisible();
    await expect(page.getByRole('button', { name: /ابدأ التعلم الآن|متابعة التعلم/ })).toBeVisible();

    // 4. Verify Syllabus Tab is active by default
    await expect(page.getByText('القسم الأول: أساسيات الحساب والكسور العشرية')).toBeVisible();
    await expect(page.getByText('مقدمة واستراتيجيات الحل السريع')).toBeVisible();

    // Take screenshot of Course Overview
    await page.screenshot({
      path: test.info().outputPath('course-overview-desktop-1440.png'),
      fullPage: true,
    });

    // 5. Test Description Tab
    await page.getByRole('button', { name: 'وصف الدورة' }).click();
    await expect(page.getByText('ماذا ستتعلم في هذه الدورة؟')).toBeVisible();
    await expect(page.getByText('مميزات الدورة')).toBeVisible();

    // 6. Test Tests Tab
    await page.getByRole('button', { name: /الاختبارات/ }).click();
    await expect(page.getByText('اختبارات الدورة التدريبية')).toBeVisible();
    await expect(page.getByRole('button', { name: /بدء الاختبار/ }).first()).toBeVisible();

    // 7. Test QA Tab
    await page.getByRole('button', { name: /سؤال وجواب/ }).click();
    await expect(page.getByText('لا توجد أسئلة مسجلة لهذه الدورة بعد.')).toBeVisible();
    await expect(page.getByPlaceholder(/اكتب سؤالك/)).toBeVisible();

    // 8. Test Files Tab
    await page.getByRole('button', { name: /ملفات الدورة/ }).click();
    await expect(page.getByText('يمكنك تحميل مذكرات الشرح والملخصات المعتمدة')).toBeVisible();

    // 9. Click on Start Learning button to transition into interactive player (?learn=1)
    await page.getByRole('button', { name: /ابدأ التعلم الآن|متابعة التعلم/ }).click();
    await page.waitForURL((url) => url.searchParams.get('learn') === '1');

    // 10. Verify inside Course Player
    await expect(page.getByTestId('legacy-course-player')).toBeVisible();
    await expect(page.getByRole('button', { name: 'الرجوع لتفاصيل الدورة' })).toBeVisible();

    // Take screenshot of Course Player
    await page.screenshot({
      path: test.info().outputPath('course-player-desktop-1440.png'),
      fullPage: true,
    });

    // 11. Click Back button to return to Course Overview
    await page.getByRole('button', { name: 'الرجوع لتفاصيل الدورة' }).click();
    await page.waitForURL((url) => !url.searchParams.has('learn'));
    await expect(heroTitle).toBeVisible();
  });

  test('2. Public Courses Catalog: Card Display, Accordion Preview, and Direct Links', async ({ page }) => {
    await setupCourseMocks(page, false);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/courses');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'دوراتي' })).toBeVisible();
    await expect(page.getByPlaceholder('ابحث في دوراتي...')).toBeVisible();

    // Verify course card
    const courseCard = page.getByText('دورة التأسيس الشاملة في القدرات العامة').first();
    await expect(courseCard).toBeVisible();

    // Click to expand accordion preview
    await courseCard.click();
    await expect(page.getByText(/محاور الدورة/)).toBeVisible();

    // Take screenshot of Courses Catalog
    await page.screenshot({
      path: test.info().outputPath('courses-catalog-desktop-1440.png'),
      fullPage: true,
    });

    // Click "عرض تفاصيل الدورة"
    await page.getByRole('link', { name: 'عرض تفاصيل الدورة' }).first().click();
    await page.waitForURL('**/course/course-101');
    await expect(page.getByRole('heading', { name: 'دورة التأسيس الشاملة في القدرات العامة' })).toBeVisible();
  });

  test('3. Admin Courses Management: Readiness Checks, Preview Modal, and Course Editor Tabs', async ({ page }) => {
    await setupCourseMocks(page, true);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/admin-dashboard/content?tab=courses');
    await page.waitForLoadState('networkidle');

    // Verify table has course and readiness badge
    await expect(page.getByRole('heading', { name: 'إدارة المحتوى التعليمي' })).toBeVisible();
    await expect(page.getByText('دورة التأسيس الشاملة في القدرات العامة')).toBeVisible();
    await expect(page.getByText('جاهز للطالب')).toBeVisible();

    // Click "معاينة" to open preview modal
    const previewBtn = page.getByRole('button', { name: 'معاينة' }).first();
    await previewBtn.click();

    // Verify Preview Modal
    await expect(page.getByText('معاينة الدورة (LMS)')).toBeVisible();
    await expect(page.getByText('جاهزية العرض: جاهز للطالب')).toBeVisible();
    await expect(page.getByRole('link', { name: 'فتح صفحة الدورة كطالب' })).toBeVisible();

    // Close preview modal
    await page.getByRole('button', { name: 'إغلاق', exact: true }).click();
    await expect(page.getByText('معاينة الدورة (LMS)')).not.toBeVisible();

    // Click "تعديل / المنهج" to open CourseEditorPanel
    await page.getByRole('button', { name: 'تعديل / المنهج' }).first().click();

    // Verify Master Builder Header & Readiness Banner
    await expect(page.getByText('تعديل الدورة (Master Builder)')).toBeVisible();
    await expect(page.getByText('الدورة جاهزة للعرض على الطالب بالكامل')).toBeVisible();
    await expect(page.getByText('معاينة صفحة الطالب ↗')).toBeVisible();

    // Verify 5 tabs in Builder
    await expect(page.getByRole('button', { name: /المنهج/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'إعدادات الدورة' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'الأسعار والتجارة' })).toBeVisible();
    await expect(page.getByRole('button', { name: /ملفات الدورة/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /الاختبارات المرتبطة/ })).toBeVisible();

    // Test switching to Pricing tab
    await page.getByRole('button', { name: 'الأسعار والتجارة' }).click();
    await expect(page.getByText('الأسعار والتجارة (Commerce & Pricing)')).toBeVisible();

    // Test switching to Files tab
    await page.getByRole('button', { name: /ملفات الدورة/ }).click();
    await expect(page.getByText('ملفات ومذكرات الدورة (Course Files)')).toBeVisible();

    // Take screenshot of Admin Course Builder
    await page.screenshot({
      path: test.info().outputPath('admin-course-builder-desktop-1440.png'),
      fullPage: true,
    });
  });
});

for (const viewer of ['guest', 'admin', 'teacher', 'parent', 'supervisor'] as const) {
  test(`public player allows ${viewer} to watch preview without student progress`, async ({ page }) => {
    await setupCourseMocks(page, false);
    await page.route('**/api/v1/auth/me', route => viewer === 'guest'
      ? json(route, { user: null })
      : json(route, { user: { ...studentUser, id: viewer, role: viewer, roles: [viewer] } }));
    const course = { ...mockCourseData.course, access: { allowed: false, configured: true, reason: 'paid_required', productId: 'product-1' },
      modules: [{ ...mockCourseData.course.modules[0], lessons: [
        { ...mockCourseData.course.modules[0].lessons[0], isPreview: true },
        { ...mockCourseData.course.modules[0].lessons[1], isPreview: false, commerceLocked: true },
      ] }] };
    await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, { course }));
    let progressRequests = 0, paidRequests = 0;
    await page.route('**/api/v1/learning-progress/**', route => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname.includes('/lessons/') || pathname.endsWith('/courses/course-101/completed')) progressRequests++;
      return json(route, {});
    });
    await page.route('**/api/v1/learning-spaces/courses/course-101/lessons/les-2', route => { paidRequests++; return route.fulfill({ status: 403 }); });
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto('/course/course-101?learn=1&lesson=les-1');
    await expect(page.getByTestId('legacy-course-player')).toBeVisible();
    await expect(page.getByText('وضع المشاهدة', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'تحديد كمكتمل' })).toHaveCount(0);
    await page.getByRole('button', { name: 'فتح قائمة الدروس' }).click();
    await expect(page.getByRole('button', { name: /قوانين الأسس والجذور/ })).toBeDisabled();
    await page.getByRole('button', { name: 'طي فهرس الدروس' }).click();
    await expect(page.getByRole('button', { name: 'فتح قائمة الدروس' })).toHaveAttribute('aria-expanded', 'false');
    expect(progressRequests).toBe(0);
    expect(paidRequests).toBe(0);
    for (const width of [360, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    }
  });
}

test('guest opens a free non-preview lesson directly without signing in', async ({ page }) => {
  await setupCourseMocks(page, false);
  await page.route('**/api/v1/auth/me', route => json(route, { user: null }));
  await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, {
    course: { ...mockCourseData.course, access: { allowed: true, configured: true, reason: 'free_product' },
      modules: [{ ...mockCourseData.course.modules[0], lessons: [{ ...mockCourseData.course.modules[0].lessons[0], isPreview: false }] }] }
  }));
  let lessonReads = 0;
  await page.route('**/api/v1/learning-spaces/courses/course-101/lessons/les-1', route => {
    lessonReads++;
    return json(route, { lesson: { ...mockLessonDetail, isPreview: false } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/course/course-101');
  await page.getByRole('button', { name: /ابدأ التعلم الآن|متابعة التعلم/ }).click();
  await expect(page.getByTestId('legacy-course-player')).toBeVisible();
  await expect(page.getByText('وضع المشاهدة', { exact: true })).toBeVisible();
  await expect.poll(() => lessonReads).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: 'تحديد كمكتمل' })).toHaveCount(0);
  await expect(page.getByText('سجّل الدخول بحساب طالب لحفظ تقدمك.')).toBeVisible();
});

test('guest sees a paid course even when presentation price is zero and can open its preview', async ({ page }) => {
  await setupCourseMocks(page, false);
  await page.route('**/api/v1/auth/me', route => json(route, { user: null }));
  await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, {
    course: { ...mockCourseData.course, presentation: { price: 0 }, access: { allowed: false, configured: true, reason: 'paid_required' },
      modules: [{ ...mockCourseData.course.modules[0], lessons: [
        { ...mockCourseData.course.modules[0].lessons[0], isPreview: true },
        { ...mockCourseData.course.modules[0].lessons[1], commerceLocked: true },
      ] }] }
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/course/course-101');
  await expect(page.getByTestId('course-access-label')).toHaveText('دورة مدفوعة');
  await expect(page.getByTestId('course-price-label')).toHaveText('السعر عند الشراء');
  await expect(page.getByRole('button', { name: 'شراء الدورة الآن' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ابدأ مجاناً الآن' })).toHaveCount(0);
  await page.getByRole('button', { name: 'مشاهدة المعاينة المجانية', exact: true }).click();
  await expect(page.getByTestId('legacy-course-player')).toBeVisible();
  await expect(page.getByTestId('course-commerce-lock')).toContainText('هذه الدورة مدفوعة');
  await expect(page.getByRole('link', { name: 'شراء الدورة' })).toHaveAttribute('href', '/checkout?courseId=course-101');
});

for (const legacyPrice of [undefined, 175]) {
  test(`published legacy course with no offer never advertises purchase from a locked lesson (${legacyPrice ?? 'blank'} price)`, async ({ page }) => {
    await setupCourseMocks(page, false);
    await page.route('**/api/v1/auth/me', route => json(route, { user: null }));
    const firstModule = mockCourseData.course.modules[0];
    await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, {
      course: {
        ...mockCourseData.course,
        presentation: legacyPrice === undefined ? {} : { price: legacyPrice },
        access: { allowed: false, configured: false, reason: 'commerce_unconfigured' },
        modules: [{
          ...firstModule,
          lessons: [
            firstModule.lessons[0],
            { ...firstModule.lessons[1], commerceLocked: true },
          ],
        }],
      },
    }));
    await page.goto('/course/course-101');
    await expect(page.getByTestId('course-access-label')).toHaveText('حالة الاشتراك غير محددة');
    await expect(page.getByTestId('course-price-label')).toHaveText('غير متاح');
    await expect(page.getByRole('button', { name: 'شراء الدورة الآن' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'ابدأ مجاناً الآن' })).toHaveCount(0);
    const lockedLesson = page.getByRole('button', { name: /قوانين الأسس والجذور وتطبيقاتها/ });
    await expect(lockedLesson).toBeVisible();
    await expect(lockedLesson).toBeDisabled();
    await expect(lockedLesson).not.toContainText('اشترك لفتح الدرس');
    await expect(page.getByRole('button', { name: 'مشاهدة المعاينة المجانية', exact: true })).toBeVisible();
  });
}

async function setupLocalCourseVideo(page: Page) {
  // Original silent, synthetic 18-second video for deterministic browser tests.
  await page.route('**/qa-course-player.webm', route => route.fulfill({
    path: fileURLToPath(new URL('./fixtures/course-player-qa.webm', import.meta.url)),
    contentType: 'video/webm',
  }));
  await page.route('**/api/v1/content/homepage-settings', route => json(route, {}));
  await page.route('**/api/v1/content/platform-font-settings', route => json(route, {}));
}

test('video stage stays fully visible below the actual title and access notice on desktop and tablets', async ({ page }) => {
  test.setTimeout(120_000);
  await setupCourseMocks(page, false);
  await setupLocalCourseVideo(page);
  await page.route('**/api/v1/auth/me', route => json(route, { user: null }));
  const course = { ...mockCourseData.course, access: { allowed: false, configured: true, reason: 'paid_required', productId: 'product-1' } };
  await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, { course }));
  await page.route('**/api/v1/learning-spaces/courses/course-101/lessons/les-1', route =>
    json(route, { lesson: { ...mockLessonDetail, type: 'video', videoUrl: '/qa-course-player.webm' } }));
  await page.setViewportSize({ width: 1363, height: 936 });
  await page.goto('/course/course-101?learn=1&lesson=les-1', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('legacy-course-player')).toBeVisible({timeout: 60_000});
  const stage = page.locator('article > div.aspect-video');
  await expect(stage).toBeVisible({timeout: 60_000});
  if (await page.getByRole('button', { name: 'إغلاق قائمة الدروس' }).isVisible()) {
    await page.getByRole('button', { name: 'إغلاق قائمة الدروس' }).click();
  }
  for (const viewport of [{ width: 1363, height: 936 }, { width: 1180, height: 820 }, { width: 1024, height: 768 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(async () => {
      const box = await stage.boundingBox();
      return !!box && box.y >= 0 && box.y + box.height <= viewport.height + 1;
    }, { message: `video must fit the initial ${viewport.width}x${viewport.height} viewport` }).toBe(true);
  }
});

test('next lesson expands its owning module when crossing a module boundary', async ({ page }) => {
  test.setTimeout(120_000);
  await setupCourseMocks(page, false);
  await setupLocalCourseVideo(page);
  await page.route('**/api/v1/auth/me', route => json(route, { user: null }));
  await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, mockCourseData));
  await page.route('**/api/v1/learning-spaces/courses/course-101/lessons/les-2', route =>
    json(route, { lesson: { ...mockLessonDetail, id: 'les-2', title: mockCourseData.course.modules[0].lessons[1].title, type: 'text' } }));
  await page.route('**/api/v1/learning-spaces/courses/course-101/lessons/les-3', route =>
    json(route, { lesson: { ...mockLessonDetail, id: 'les-3', title: mockCourseData.course.modules[1].lessons[0].title, type: 'text' } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/course/course-101?learn=1&lesson=les-2', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('legacy-course-player')).toBeVisible({timeout: 60_000});
  const module = page.getByRole('button', { name: /القسم الثاني: التناظر اللفظي/ });
  await expect(module).toHaveAttribute('aria-expanded', 'false', {timeout: 20_000});
  await page.getByRole('button', { name: 'الدرس التالي' }).click();
  await expect(module).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: /أنماط التناظر اللفظي وكشف الفخاخ/ })).toBeVisible({timeout: 60_000});
});

test('course video controls are Arabic and their icons do not depend on an external CDN', async ({ page }) => {
  test.setTimeout(120_000);
  await setupCourseMocks(page, false);
  await setupLocalCourseVideo(page);
  await page.route('**/api/v1/auth/me', route => json(route, { user: null }));
  await page.route('**/api/v1/learning-spaces/courses/course-101', route => json(route, mockCourseData));
  await page.route('**/api/v1/learning-spaces/courses/course-101/lessons/les-1', route =>
    json(route, { lesson: { ...mockLessonDetail, type: 'video', videoUrl: '/qa-course-player.webm' } }));
  await page.route('https://cdn.plyr.io/**', route => route.abort());
  await page.goto('/course/course-101?learn=1&lesson=les-1', { waitUntil: 'domcontentloaded' });
  const player = page.locator('.almeaa-video-player');
  await expect(player).toBeVisible({ timeout: 60_000 });
  const control = player.locator('.plyr__controls button[data-plyr="play"]');
  await expect(control).toBeVisible({ timeout: 30_000 });
  await expect(control).toHaveAccessibleName('تشغيل');
  const icon = control.locator('svg use').first();
  await expect.poll(() => icon.evaluate(el => {
    const ref = el.getAttribute('href') || el.getAttribute('xlink:href') || '';
    const url = new URL(ref, window.location.href);
    return url.origin === window.location.origin && url.pathname.endsWith('.svg') && url.hash.startsWith('#plyr-');
  })).toBe(true);
  await expect(player.locator('.plyr__controls button[data-plyr="fullscreen"]')).toHaveAccessibleName('ملء الشاشة');
});
