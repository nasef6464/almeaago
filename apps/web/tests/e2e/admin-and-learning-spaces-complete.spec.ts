import { expect, test, type Page, type Route } from '@playwright/test';
import path from 'path';

const ARTIFACTS_DIR = path.join('test-results', 'admin-learning-evidence');

const admin = {
  id: 'admin-1',
  email: 'admin@example.com',
  name: 'مدير المنصة',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'admin',
  roles: ['admin'],
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function setupMocks(page: Page) {
  await page.route('**/api/v1/assessment-placements/available?**', (route) => {
    const slot = new URL(route.request().url()).searchParams.get('slot');
    const title = slot === 'training' ? 'تدريب التناظر اللفظي' : 'اختبار اللفظي الشامل';
    return json(route, {items:[{placementId:`placement-${slot}`,assessmentId:`assessment-${slot}`,assessmentVersion:1,assessmentKind:'normal',title,slot,pathId:'018f0000-0000-7000-8000-000000000030',subjectId:'018f0000-0000-7000-8000-000000000031',accessType:'free',accessAllowed:true,canStart:true,attemptCount:0,maxAttempts:3}],page:1,limit:50,hasMore:false});
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('almeaa-dismissed-announcement-ads', JSON.stringify(['ad_welcome_offer', 'ad_qudrat_launch', 'ad_nafes_banner']));
  });
  await page.route('**/api/v1/auth/me', (route) => json(route, { user: admin }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-admin-complete' }));
  await page.route('**/api/v1/content/public-announcement-ads', (route) => json(route, { announcementAds: [] }));
  await page.route('**/api/v1/content/announcement-ads', (route) =>
    json(route, {
      announcementAds: [
        {
          id: 'ad-mock-1',
          title: 'عرض الترحيب',
          subtitle: 'احصل على خصم الاشتراك',
          badgeText: 'جديد',
          bodyText: 'إعلان تجريبي لمعاينة لوحة الإعلانات.',
          imageUrl: '/assets/ads/ad-welcome.png',
          imageFit: 'cover',
          ctaLabel: 'اشترك الآن',
          ctaUrl: '/pricing',
          surface: 'popup',
          targetAudience: 'all',
          theme: 'indigo',
          showDelaySeconds: 2,
          autoCloseSeconds: 0,
          frequency: 'once_per_session',
          priority: 1,
          isActive: true,
        },
      ],
    }),
  );
  await page.route('**/api/v1/schools*', (route) =>
    json(route, {
      schools: [{ id: 'sch-1', code: 'SCH-01', name: 'مدارس المجد النموذجية', status: 'active' }],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    }),
  );
  await page.route('**/api/v1/foundation/topics*', (route) =>
    json(route, {
      items: [
        {
          id: 'top-1',
          pathId: '018f0000-0000-7000-8000-000000000030',
          subjectId: '018f0000-0000-7000-8000-000000000031',
          parentTopicId: '',
          code: 'TOPIC-01',
          title: 'أساسيات التناظر اللفظي والعلاقات',
          sortOrder: 1,
          status: 'active',
          isVisible: true,
          isLocked: false,
        },
      ],
      page: 1,
      limit: 20,
      hasMore: false,
    }),
  );
  await page.route('**/api/v1/taxonomy/admin/bootstrap', (route) =>
    json(route, {
      paths: [
        {
          id: '018f0000-0000-7000-8000-000000000030',
          code: 'QUDRAT',
          name: 'القدرات العامة',
          description: 'مسار قياس لاختبار القدرات العامة للقسمين العلمي والأدبي.',
          sortOrder: 0,
          status: 'active',
          color: 'indigo',
          icon: '📐',
        },
        {
          id: '018f0000-0000-7000-8000-000000000040',
          code: 'TAHSILI',
          name: 'التحصيلي',
          description: 'مسار قياس للاختبار التحصيلي لطلاب الثانوية.',
          sortOrder: 1,
          status: 'active',
          color: 'emerald',
          icon: '🧪',
        },
      ],
      levels: [],
      subjects: [
        {
          id: '018f0000-0000-7000-8000-000000000031',
          pathId: '018f0000-0000-7000-8000-000000000030',
          code: 'VERBAL',
          name: 'اللفظي',
          sortOrder: 0,
          status: 'active',
          color: 'teal',
          icon: '📖',
          settings: {
            showCourses: true,
            showSkills: true,
            lockSkillsForNonSubscribers: false,
            showBanks: true,
            lockBanksForNonSubscribers: false,
            showTests: true,
            lockTestsForNonSubscribers: false,
            showLibrary: true,
            lockLibraryForNonSubscribers: false,
          },
        },
        {
          id: '018f0000-0000-7000-8000-000000000032',
          pathId: '018f0000-0000-7000-8000-000000000030',
          code: 'QUANT',
          name: 'الكمي',
          sortOrder: 1,
          status: 'active',
          color: 'indigo',
          icon: '🔢',
        },
      ],
      skills: [
        {
          id: 'sk-1',
          subjectId: '018f0000-0000-7000-8000-000000000031',
          code: 'SK-01',
          name: 'التناظر اللفظي',
          description: 'إدراك العلاقات بين المفردات',
          kind: 'main',
          sortOrder: 10,
          status: 'active',
        },
        {
          id: 'sk-2',
          subjectId: '018f0000-0000-7000-8000-000000000031',
          parentSkillId: 'sk-1',
          code: 'SK-01-A',
          name: 'علاقة الجزء بالكل',
          description: 'تحديد علاقات التجزئة والتركيب',
          kind: 'sub',
          sortOrder: 20,
          status: 'active',
        },
        {
          id: 'sk-3',
          subjectId: '018f0000-0000-7000-8000-000000000031',
          code: 'SK-02',
          name: 'استيعاب المقروء',
          description: 'فهم النصوص واستنتاج المعاني',
          kind: 'main',
          sortOrder: 30,
          status: 'active',
        },
      ],
    }),
  );
  await page.route('**/api/v1/taxonomy/bootstrap*', (route) =>
    json(route, {
      paths: [
        {
          id: '018f0000-0000-7000-8000-000000000030',
          code: 'QUDRAT',
          name: 'القدرات العامة',
          color: 'indigo',
        },
      ],
      levels: [],
      subjects: [
        {
          id: '018f0000-0000-7000-8000-000000000031',
          pathId: '018f0000-0000-7000-8000-000000000030',
          code: 'VERBAL',
          name: 'اللفظي',
          color: 'teal',
          settings: {
            showCourses: true,
            showSkills: true,
            lockSkillsForNonSubscribers: false,
            showBanks: true,
            lockBanksForNonSubscribers: false,
            showTests: true,
            lockTestsForNonSubscribers: false,
            showLibrary: true,
            lockLibraryForNonSubscribers: false,
          },
        },
      ],
      skills: [],
    }),
  );
  await page.route('**/api/v1/learning-spaces/**', (route) =>
    json(route, {
      pathId: '018f0000-0000-7000-8000-000000000030',
      subjectId: '018f0000-0000-7000-8000-000000000031',
      courses: {
        items: [
          {
            id: 'crs-1',
            title: 'دورة تأسيس اللفظي الشاملة',
            description: 'شرح مفصل لكافة استراتيجيات استيعاب المقروء والتناظر والخطأ السياقي.',
            level: 'تأسيس',
            instructor: 'أ. خالد التميمي',
            duration: '14 ساعة',
            enrolledCount: 320,
          },
        ],
      },
      foundation: {
        items: [
          {
            id: 'fnd-1',
            title: 'إتقان التناظر اللفظي',
            description: 'العلاقات العشر الأكثر تكراراً في اختبارات قياس المحوسبة والورقية.',
            isLocked: false,
            lessonsCount: 6,
            quizzesCount: 2,
            supportFilesCount: 1,
            lessons: [{ id: 'les-1', title: 'علاقة الجزء بالكل والسببية', duration: '12:40' }],
            quizzes: [{ id: 'q-1', title: 'اختبار قصير: 10 مسائل تناظر' }],
            supportFiles: [{ id: 'f-1', title: 'ملخص جداول علاقات التناظر PDF' }],
          },
        ],
      },
      questions: { items: [] },
      exams: { items: [] },
      library: {
        items: [
          {
            id: 'lib-1',
            title: 'حقيبة تجميعات 1445 اللفظي',
            description: 'ملف PDF يحتوي على أحدث النماذج المنقحة مع مفاتيح الإجابة.',
            type: 'pdf',
            isLocked: false,
            externalUrl: 'https://example.com/verbal-bag.pdf',
          },
        ],
      },
    }),
  );
  await page.route('**/api/v1/learning-spaces/foundation/*', (route) =>
    json(route, {
      topic: {
        id: 'fnd-1',
        parentTopicId: '',
        title: 'إتقان التناظر اللفظي',
        description: 'العلاقات العشر الأكثر تكراراً في اختبارات قياس المحوسبة والورقية.',
        sortOrder: 1,
        isLocked: false,
        lessons: [
          {
            id: 'les-1',
            title: 'علاقة الجزء بالكل والسببية',
            description: 'شرح مفصل مع أمثلة وتطبيقات عملية',
            type: 'video',
            durationSeconds: 760,
            isLocked: false,
            isPreview: false,
            commerceLocked: false,
            sortOrder: 1,
          },
        ],
        libraryItems: [
          {
            id: 'lib-fnd-1',
            title: 'ملخص جداول علاقات التناظر PDF',
            description: 'ملخص للقواعد الأساسية',
            type: 'pdf',
            isLocked: false,
          },
        ],
      },
    }),
  );
}

test.describe('Complete Admin Departments and Learning Space Parity Suite', () => {
  test('1. Subject Settings in Taxonomy Admin Page (/admin-dashboard/taxonomy)', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin-dashboard/taxonomy?tab=subjects&subject=018f0000-0000-7000-8000-000000000031&subjectTab=settings');
    await page.waitForLoadState('networkidle');

    // 1. Check Subject Settings Title & Controls
    await expect(page.getByRole('heading', { name: /التحكم بما يظهر للطالب في صفحة التعلم/ })).toBeVisible();
    await expect(page.getByText('تبويب "الدورات والباقات"')).toBeVisible();
    await expect(page.getByText('تبويب "التأسيس والمهارات"')).toBeVisible();
    await expect(page.getByText('قفل التأسيس لغير المشتركين')).toBeVisible();
    await expect(page.getByText('تبويب "التدريب وبنك الأسئلة"')).toBeVisible();
    await expect(page.getByText('تبويب "الاختبارات والتقييم"')).toBeVisible();
    await expect(page.getByText('تبويب "المكتبة والمراجع"')).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'admin-subject-settings-desktop-1440.png'), fullPage: true });
  });

  test('2. Student Learning Space (/learning): Full 5 Tabs and Content Breakdown', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/learning?pathId=018f0000-0000-7000-8000-000000000030&subjectId=018f0000-0000-7000-8000-000000000031&tab=courses');
    await page.waitForLoadState('networkidle');

    // Check header
    await expect(page.getByRole('heading', { name: /القدرات العامة \(اللفظي\)/ })).toBeVisible();

    // Check Courses tab content
    await expect(page.getByText('دورة تأسيس اللفظي الشاملة')).toBeVisible();

    // Check Foundation tab
    await page.getByRole('button', { name: 'التأسيس' }).click();
    await expect(page.getByText('إتقان التناظر اللفظي')).toBeVisible();

    // Open Foundation breakdown dialog
    await page.getByRole('button', { name: /إتقان التناظر اللفظي/ }).click();
    await expect(page.getByTestId('foundation-topic-dialog').getByRole('heading', { name: 'إتقان التناظر اللفظي' })).toBeVisible();
    await expect(page.getByText('علاقة الجزء بالكل والسببية')).toBeVisible();

    // Close Dialog
    await page.getByRole('button', { name: 'إغلاق' }).click();
    await expect(page.getByTestId('foundation-topic-dialog')).not.toBeVisible();

    // Check Training tab
    await page.getByRole('button', { name: 'التدريب', exact: true }).click();
    await expect(page.getByRole('heading', { name: /التدريب وبنك الأسئلة|تدريب وبنك أسئلة/ })).toBeVisible();
    await expect(page.getByText('تدريب التناظر اللفظي')).toBeVisible();

    // Check Exams tab
    await page.getByRole('button', { name: 'الاختبارات', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'اختبار اللفظي الشامل' })).toBeVisible();

    // Check Library tab
    await page.getByRole('button', { name: 'المكتبة', exact: true }).click();
    await expect(page.getByText('حقيبة تجميعات 1445 اللفظي')).toBeVisible();
    const downloadLink = page.getByRole('link', { name: /تحميل \/ فتح/ });
    await expect(downloadLink).toBeVisible();
    await expect(downloadLink).toHaveAttribute('href', 'https://example.com/verbal-bag.pdf');

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'learning-space-verbal-desktop-1440.png'), fullPage: true });
  });

  test('3. Announcement Ads Workspace (/admin-dashboard/announcements)', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin-dashboard/announcements');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'الإعلانات العائمة والتنبيهات الترويجية' })).toBeVisible();
    await expect(page.getByText('قوالب إعلانية جاهزة للمنصة')).toBeVisible();
    await expect(page.getByText('معرض صور المنصة الجاهزة')).toBeVisible();
    await expect(page.getByText('المعاينة التقريبية')).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'admin-announcements-desktop-1440.png'), fullPage: true });
  });

  test('4. Platform Integrations Workspace (/admin-dashboard/integrations)', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin-dashboard/integrations');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'إدارة التكاملات وبوابة التسجيل' })).toBeVisible();
    await expect(page.getByText('السماح بالتسجيل الذاتي')).toBeVisible();

    // Check Providers tab
    await page.getByRole('button', { name: 'مزودو الفصول والبث المباشر' }).click();
    await expect(page.getByText('Google Meet')).toBeVisible();
    await expect(page.getByText('Zoom Meetings')).toBeVisible();
    await expect(page.getByText('Microsoft Teams')).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'admin-integrations-desktop-1440.png'), fullPage: true });
  });

  test('5. Backups and Recovery Workspace (/admin-dashboard/backups)', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin-dashboard/backups');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'مركز النسخ الاحتياطي والاستعادة' })).toBeVisible();
    await expect(page.getByText('إنشاء وتنزيل نسخة احتياطية')).toBeVisible();
    await expect(page.getByText('فحص ملف احتياطي')).toBeVisible();
    await expect(page.getByText('سجل النسخ الاحتياطية والتصدير الأخير')).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'admin-backups-desktop-1440.png'), fullPage: true });
  });

  test('6. Taxonomy Paths, Subjects Filters and Skill Tree Actions (/admin-dashboard/taxonomy)', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin-dashboard/taxonomy');
    await page.waitForLoadState('networkidle');

    // 1. Verify Path Search in Sidebar
    const pathSearchInput = page.getByPlaceholder('ابحث بالاسم أو الرمز...');
    await expect(pathSearchInput).toBeVisible();
    await pathSearchInput.fill('التحصيلي');
    await expect(page.getByText('التحصيلي', { exact: true })).toBeVisible();
    await pathSearchInput.clear();

    // 2. Verify Subject Search in Subjects tab
    const subjectSearchInput = page.getByPlaceholder('البحث في مواد المسار بالاسم أو الكود...');
    await expect(subjectSearchInput).toBeVisible();
    await subjectSearchInput.fill('الكمي');
    await expect(page.getByRole('heading', { name: 'الكمي' })).toBeVisible();
    await subjectSearchInput.clear();

    // 3. Open Skills Tab for Verbal Subject
    await page.goto('/admin-dashboard/taxonomy?tab=subjects&subject=018f0000-0000-7000-8000-000000000031&subjectTab=skills');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: /شجرة مهارات اللفظي/ })).toBeVisible();
    await expect(page.locator('strong').filter({ hasText: 'التناظر اللفظي' })).toBeVisible();
    await expect(page.getByText('علاقة الجزء بالكل', { exact: true })).toBeVisible();
    await expect(page.getByText('تابعة للمهارة الرئيسية:')).toBeVisible();

    // 4. Click Add Skill to open modal
    await page.getByRole('button', { name: 'إضافة مهارة' }).click();
    await expect(page.getByRole('heading', { name: /إضافة مهارة جديدة/ })).toBeVisible();
    await expect(page.getByPlaceholder('مثال: SKILL-01')).toBeVisible();
    await expect(page.getByPlaceholder('مثال: استيعاب المقروء وحل المسائل اللفظية')).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'admin-taxonomy-skills-desktop-1440.png'), fullPage: true });

    // Close Modal
    await page.keyboard.press('Escape');
  });

  test('7. Foundation Center Direct Navigation (/admin-dashboard/content?tab=foundation)', async ({ page }) => {
    await setupMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/admin-dashboard');
    await page.waitForLoadState('networkidle');

    // Click on Foundation Center link in sidebar
    await page.getByRole('link', { name: 'مركز التأسيس' }).click();
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('heading', { name: 'إدارة المحتوى التعليمي' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'التأسيس' })).toBeVisible();
    await expect(page.getByText('أساسيات التناظر اللفظي والعلاقات')).toBeVisible();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'admin-foundation-center-desktop-1440.png'), fullPage: true });
  });
});

test('subject course list uses exact scope and supports retry and pagination', async ({page}) => {
  await setupMocks(page);
  const pathId = '018f0000-0000-7000-8000-000000000030';
  const subjectId = '018f0000-0000-7000-8000-000000000031';
  const siblingId = '018f0000-0000-7000-8000-000000000032';
  const course = (id: string, title: string, subject: string) => ({
    id, title, pathId, subjectId: subject, instructorName: 'مدرب', durationMinutes: 30,
    level: 'beginner', ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '',
    workflowStatus: 'draft', isVisible: false, isPublished: false, revision: 1, updatedAt: '2026-12-25T00:00:00Z',
  });
  let fail = true;
  const requests: number[] = [];
  await page.route('**/api/v1/courses?*', route => {
    const q = new URL(route.request().url()).searchParams;
    const number = Number(q.get('page') || 1);
    if (q.get('pathId') !== pathId || q.get('subjectId') !== subjectId) {
      return json(route, {items:[course('sibling','دورة مادة أخرى',siblingId)],page:number,limit:100,hasMore:false});
    }
    requests.push(number);
    if (fail) return json(route,{message:'unavailable'},503);
    return json(route,{items:number === 1 ? [
      course('first','الدورة الأولى للمادة',subjectId),course('sibling','دورة مادة أخرى',siblingId),
    ] : [course('second','الدورة الثانية للمادة',subjectId)],page:number,limit:50,hasMore:number===1});
  });
  await page.goto('/admin-dashboard/taxonomy?tab=subjects&subject='+subjectId+'&subjectTab=courses');
  await expect(page.getByText('تعذر تحميل دورات هذه المادة.')).toBeVisible();
  fail = false;
  await page.getByRole('button',{name:'إعادة المحاولة'}).click();
  await expect(page.getByText('الدورة الأولى للمادة',{exact:true})).toBeVisible();
  await expect(page.getByText('دورة مادة أخرى',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'الصفحة التالية'}).click();
  await expect(page.getByText('الدورة الثانية للمادة',{exact:true})).toBeVisible();
  await expect(page.getByText('الدورة الأولى للمادة',{exact:true})).toHaveCount(0);
  expect(requests).toContain(2);
  const managementRequest = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.pathname === '/api/v1/courses' && url.searchParams.get('pathId') === pathId && url.searchParams.get('subjectId') === subjectId;
  });
  await page.getByRole('link',{name:'إدارة المحتوى والدورات'}).click();
  await managementRequest;
  await expect(page).toHaveURL(url => url.pathname === '/admin-dashboard/content' && url.searchParams.get('pathId') === pathId && url.searchParams.get('subjectId') === subjectId);
  await expect(page.locator('select').filter({has:page.locator('option[value="'+subjectId+'"]')})).toHaveValue(subjectId);
});

test('path package composer combines whole subjects and selected sections without widening scope', async ({page}) => {
  await setupMocks(page);
  const pathId='018f0000-0000-7000-8000-000000000030', verbal='018f0000-0000-7000-8000-000000000031', quant='018f0000-0000-7000-8000-000000000032';
  let body: any, posts=0;
  const products:any[]=[];
  await page.route('**/api/v1/commerce/products?**',route=>json(route,{items:products,hasMore:false,page:1,limit:100}));
  await page.route('**/api/v1/commerce/products',async route=>{
    expect(route.request().method()).toBe('POST');
    body=route.request().postDataJSON();posts++;
    const product={...body,id:'scope-product-'+posts,revision:1,package:{...body.package,id:'pkg-'+posts,productId:'scope-product-'+posts}};
    products.push(product);return json(route,{product},201);
  });
  await page.goto('/admin-dashboard/taxonomy?path='+pathId+'&pathTab=packages');
  await page.getByRole('button',{name:'إنشاء باقة مسار',exact:true}).click();
  const editor=page.locator('.fixed.inset-0').filter({hasText:'إنشاء باقة جديدة لمسار'});
  await expect(editor.getByRole('button',{name:'إضافة نطاق آخر',exact:true})).toBeVisible();
  const rows=editor.getByTestId('package-scope-row');
  await expect(rows).toHaveCount(1);
  await rows.nth(0).getByRole('combobox').selectOption(verbal);
  await rows.nth(0).getByLabel('التأسيس',{exact:true}).check();
  await rows.nth(0).getByLabel('الاختبارات',{exact:true}).check();
  await editor.getByRole('button',{name:'إضافة نطاق آخر',exact:true}).click();
  await expect(rows).toHaveCount(2);
  await rows.nth(1).getByRole('combobox').selectOption(quant);
  await rows.nth(1).getByLabel('جميع المحتويات',{exact:true}).check();
  await editor.getByRole('button',{name:'إضافة نطاق آخر',exact:true}).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2).getByRole('combobox').locator('option')).toHaveCount(3);
  // A new row deliberately grants nothing until the administrator selects a section.
  await editor.getByRole('button',{name:'إنشاء وتفعيل الباقة',exact:true}).click();
  expect(posts).toBe(0);
  await rows.nth(2).getByLabel('المحاكيات',{exact:true}).check();
  await editor.getByRole('button',{name:'إنشاء وتفعيل الباقة',exact:true}).click();
  await expect.poll(()=>posts).toBe(1);
  expect(body.package.items).toEqual(expect.arrayContaining([
    {scopeType:'subject',courseId:'',pathId:'',subjectId:verbal,contentType:'foundation'},
    {scopeType:'subject',courseId:'',pathId:'',subjectId:verbal,contentType:'tests'},
    {scopeType:'subject',courseId:'',pathId:'',subjectId:quant,contentType:''},
    {scopeType:'path',courseId:'',pathId,subjectId:'',contentType:'mock_exams'},
  ]));
  expect(body.package.items).toHaveLength(4);
  await expect(editor).toHaveCount(0);
  const original=products[0];
  await page.route('**/api/v1/commerce/products/scope-product-1',async route=>{
    if (route.request().method()==='GET')return json(route,{product:products[0]});
    expect(route.request().method()).toBe('PUT');
    const body=route.request().postDataJSON();
    expect(body.expectedRevision).toBe(1);
    const update=body.product;
    expect(update.priceMinor).toBe(1499);
    expect(update.package.items).toEqual(original.package.items);
    products[0]={...original,...update,revision:2};
    return json(route,{product:products[0]});
  });
  const card=page.getByTestId('path-package-admin-card').filter({hasText:original.name});
  await card.getByRole('button',{name:'تعديل الباقة',exact:true}).click();
  const edit=page.getByRole('dialog',{name:/تعديل باقة/});
  await edit.getByLabel('السعر بالهللة').fill('1499');
  await edit.getByRole('button',{name:'حفظ تعديلات الباقة',exact:true}).click();
  await expect(edit).toHaveCount(0);
  await expect(card).toContainText('14.99 SAR');
  expect(posts).toBe(1);
  await card.getByRole('button',{name:'إنشاء نسخة جديدة',exact:true}).click();
  const clone=page.getByRole('dialog',{name:/إنشاء نسخة جديدة/});
  await expect(clone.getByLabel('إظهار الباقة للبيع بعد الإنشاء')).not.toBeChecked();
  await expect(clone.getByTestId('package-scope-row')).toHaveCount(3);
  await clone.getByRole('button',{name:'إنشاء باقة مخفية',exact:true}).click();
  await expect.poll(()=>posts).toBe(2);
  expect(products[1].code).not.toBe(original.code);
  expect(products[1].copiedFromProductId).toBe(original.id);
  expect(products[1].copiedFromProductRevision).toBe(2);
  expect(products[1].isVisible).toBe(false);
  expect(products[1].package.items).toEqual(products[0].package.items);
  expect(products[0].isVisible).toBe(true);
  await expect(clone).toHaveCount(0);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:844});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  }
});
