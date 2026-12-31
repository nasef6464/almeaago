import { expect, test, type Page, type Route } from '@playwright/test';

function json(route:Route,body:unknown,status=200){
  return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
}

async function signedOut(page:Page){
  await page.route('**/api/v1/auth/me',route=>json(route,{error:{message:'unauthenticated'}},401));
}

const student={
  id:'student-ui-1',email:'student@example.com',name:'طالب المئة',status:'active',avatarUrl:'',emailVerified:true,
  role:'student',roles:['student'],
};

const teacher={
  id:'teacher-ui-1',email:'teacher@example.com',name:'معلم المئة',status:'active',avatarUrl:'',emailVerified:true,
  role:'teacher',roles:['teacher'],
};
const supervisor={
  id:'supervisor-ui-1',email:'supervisor@example.com',name:'مشرف المدرسة',status:'active',avatarUrl:'',emailVerified:true,
  role:'supervisor',roles:['supervisor'],
};
const admin={
  id:'admin-ui-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,
  role:'admin',roles:['admin'],
};

test('public landing restores the real platform identity on desktop',async({page})=>{
  await signedOut(page);
  await page.route('**/api/v1/content/homepage-settings', route => json(route, {}, 503));
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/');

  await expect(page).toHaveTitle(/منصة المئة/);
  await expect(page.getByTestId('public-landing')).toBeVisible();
  await expect(page.getByRole('heading',{name:'حقق المئة في اختباراتك'})).toBeVisible();
  await expect(page.getByText('منصة للتدريب على القدرات والتحصيلي')).toBeVisible();
  await expect(page.getByText(/ضمان أعلى الدرجات|انضم لآلاف الطلاب/)).toHaveCount(0);
  await expect(page.getByRole('link',{name:'ابدأ التدريب مجانًا'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'كل ما تحتاجه للتفوق'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'الدورات الأكثر طلبًا'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'مقالات ومراجعات مهمة'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'لماذا يختار الطلاب منصة المئة؟'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'محطات التفوق الذكي في منصة المئة'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'قصص نجاح نعتز بها'})).toBeVisible();
  await expect(page.getByRole('button',{name:'الصورة التالية'})).toBeVisible();
  await page.getByRole('button',{name:/النمط السيبراني الليلي/}).click();
  await expect(page.getByText('بطل القدرات العامة')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/public-landing-desktop.png',fullPage:true});
});

test('guest can open the original assistant launcher and navigate to student reviews', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await signedOut(page);
  const tutorRequests: string[] = [];
  await page.route('**/api/v1/ai/chat', route => {
    tutorRequests.push(route.request().method());
    return json(route, {}, 503);
  });
  await page.route('**/api/v1/content/homepage-settings', route => json(route, { testimonials: [
    { id: 'review', name: 'طالب تجريبي', text: 'تجربة مراجعة تجريبية', degree: '', image: '' },
  ] }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const launcher = page.getByRole('button', { name: 'فتح المساعد الذكي', exact: true });
  const panel = page.getByRole('dialog', { name: 'المساعد الذكي', exact: true });
  for (const viewport of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await launcher.click();
    await expect(panel).toBeVisible();
    await expect(launcher).toHaveAttribute('aria-expanded', 'true');
    const autoSpeech = panel.getByRole('button', { name: 'قراءة الردود صوتيًا' });
    await expect(panel.getByRole('button', { name: 'إملاء صوتي' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'رفع صورة' })).toBeVisible();
    await autoSpeech.click();
    await expect(autoSpeech).toHaveAttribute('aria-pressed', 'true');
    await autoSpeech.click();
    await expect(autoSpeech).toHaveAttribute('aria-pressed', 'false');
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({ path: testInfo.outputPath(`assistant-${viewport.width}.png`), animations: 'disabled' });
    await panel.getByRole('button', { name: 'إغلاق', exact: true }).click();
    await expect(launcher).toHaveAttribute('aria-expanded', 'false');
  }

  const reviews = page.getByRole('link', { name: 'تقييم الطلاب', exact: true });
  await expect(reviews).not.toContainText(/99%|98%|97%|4\.9/);
  await reviews.click();
  await expect(page).toHaveURL(/#testimonials$/);
  await expect(page.getByText('تجربة مراجعة تجريبية')).toBeVisible();
  expect(tutorRequests).toEqual([]);
});

test('homepage assistant sends one question at a time and recovers from a failed reply', async ({ page }) => {
  await signedOut(page);
  let finishFirst!: () => void;
  const firstReply = new Promise<void>(resolve => { finishFirst = resolve; });
  const posted: Array<{ message: string; tutorSessionId: string }> = [];
  await page.route('**/api/v1/ai/chat', async route => {
    posted.push(route.request().postDataJSON());
    if (posted.length === 1) {
      await firstReply;
      await json(route, {}, 503);
      return;
    }
    await json(route, { text: 'ابدأ بتوحيد المقامات.' });
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'فتح المساعد الذكي', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'المساعد الذكي', exact: true });
  try {
    await expect(panel.getByText('مرشد الطالب', { exact: true })).toBeVisible();
    await expect(panel.getByText('Gemini', { exact: true })).toHaveCount(0);
    const question = panel.getByRole('textbox', { name: 'سؤالك' });
    await question.fill('كيف أجمع الكسور؟');
    await panel.getByRole('button', { name: 'إرسال السؤال' }).click();
    await expect.poll(() => posted.length).toBe(1);
    await question.fill('كيف أوحّد المقامات؟');
    await question.press('Enter');
    await expect(panel.getByRole('button', { name: 'إرسال السؤال' })).toBeDisabled();
    await expect(question).toHaveValue('كيف أوحّد المقامات؟');
    expect(posted.map(item => item.message)).toEqual(['كيف أجمع الكسور؟']);
    finishFirst();

    await expect(panel.getByText(/حدث خطأ مؤقت/)).toBeVisible();
    await question.press('Enter');
    await expect(panel.getByText('ابدأ بتوحيد المقامات.')).toBeVisible();
    expect(posted.map(item => item.message)).toEqual(['كيف أجمع الكسور؟', 'كيف أوحّد المقامات؟']);
    expect(posted[0].tutorSessionId).toBeTruthy();
    expect(posted[1].tutorSessionId).toBe(posted[0].tutorSessionId);
  } finally {
    finishFirst();
  }
});

test('homepage only shows student reviews saved in settings', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await signedOut(page);
  let hasReview = false;
  await page.route('**/api/v1/content/homepage-settings', route => json(route, {
    testimonials: hasReview ? [
      { id: 'published-review', name: 'طالب تجريبي', text: 'التدريب ساعدني في ترتيب المراجعة.', degree: '' },
    ] : [],
  }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const reviews = page.locator('#testimonials');
  await expect(reviews.getByText('لا توجد آراء منشورة حاليًا.')).toBeVisible();
  await expect(reviews.getByText('98% قدرات')).toHaveCount(0);

  hasReview = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(reviews.getByText('التدريب ساعدني في ترتيب المراجعة.', { exact: false })).toBeVisible();
  await expect(reviews.getByText(/مشترك معتمد|تجربة موثقة/)).toHaveCount(0);
  for (const viewport of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await reviews.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await reviews.screenshot({ path: testInfo.outputPath(`reviews-${viewport.width}.png`), animations: 'disabled' });
  }
});

test('guest course button preserves its destination while homepage settings are unavailable', async ({ page }) => {
  await signedOut(page);
  let savedSettings = false;
  let releaseSettings!: () => void;
  const pendingSettings = new Promise<void>((resolve) => { releaseSettings = resolve; });
  const settingsRoute = '**/api/v1/content/homepage-settings';
  await page.route(settingsRoute, async (route) => {
    if (savedSettings) {
      return json(route, { hero: { secondaryCtaLabel: 'تعرّف على المنصة', secondaryCtaLink: '/about' } });
    }
    await pendingSettings;
    return json(route, { error: { message: 'Temporarily unavailable' } }, 503);
  });

  const landing = page.getByTestId('public-landing');
  const courses = landing.getByRole('link', { name: 'تصفح الدورات', exact: true });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await expect(courses).toBeVisible();
      await expect(courses).toHaveAttribute('href', '/courses');
    }
    const unavailable = page.waitForResponse((response) =>
      response.url().endsWith('/api/v1/content/homepage-settings') && response.status() === 503,
    );
    releaseSettings();
    await unavailable;
    await expect(courses).toHaveAttribute('href', '/courses');
    await courses.click();
    await expect(page).toHaveURL(/\/courses$/);

    savedSettings = true;
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const configured = landing.getByRole('link', { name: 'تعرّف على المنصة', exact: true });
    await expect(configured).toHaveAttribute('href', '/about');
    await configured.click();
    await expect(page).toHaveURL(/\/about$/);
  } finally {
    releaseSettings();
  }
});

test('homepage honors saved statistic cards and distinguishes unavailable counts from zero', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  await signedOut(page);
  let courseCount: number | null = 0;
  await page.route('**/api/v1/courses/public?*', (route) => {
    if (courseCount === null) return json(route, {}, 503);
    return json(route, {
      items: Array.from({ length: courseCount }, (_, index) => ({
        id: String(index), title: `دورة ${index}`, instructorName: '', thumbnailUrl: '',
      })),
    });
  });
  await page.route('**/api/v1/content/homepage-settings', (route) => json(route, {
    stats: [
      { id: 'learners', label: 'متعلمون', mode: 'manual', source: 'students', manualValue: '125' },
      { id: 'published', label: 'دورات منشورة', mode: 'dynamic', source: 'courses' },
      { id: 'rating', label: 'التقييم العام', mode: 'dynamic', source: 'rating', manualValue: '4.9' },
      { id: 'assets', label: 'المواد', mode: 'manual', source: 'assets', manualValue: '0' },
    ],
  }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const cards = page.getByRole('region', { name: 'إحصاءات المنصة' });
  const courseCard = cards.getByRole('listitem').filter({ hasText: 'دورات منشورة' });
  await expect(cards.getByRole('listitem')).toHaveCount(4);
  await expect(cards.getByRole('listitem').first()).toContainText('125');
  await expect(cards.getByRole('listitem').first()).toContainText('متعلمون');
  await expect(courseCard.getByText('0', { exact: true })).toBeVisible();
  await expect(cards.getByRole('listitem').filter({ hasText: 'التقييم العام' }).getByText('غير متاح', { exact: true })).toBeAttached();
  await expect(cards.getByRole('listitem').filter({ hasText: 'المواد' }).getByText('0', { exact: true })).toBeVisible();
  await expect(cards).not.toContainText('4.9');

  for (const viewport of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => cards.evaluate(element => getComputedStyle(element).direction)).toBe('rtl');
    await testInfo.attach(`homepage-statistics-${viewport.width}`, { body: await cards.screenshot(), contentType: 'image/png' });
  }

  courseCount = 100;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(courseCard.getByText('100+', { exact: true })).toBeVisible();

  courseCount = null;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert').filter({ hasText: 'تعذر تحميل الدورات حاليًا.' })).toBeVisible();
  await expect(courseCard.getByText('غير متاح', { exact: true })).toBeAttached();
  await expect(courseCard.getByText('0', { exact: true })).toHaveCount(0);
});

test('public landing is bounded on phone and opens the responsive menu',async({page})=>{
  await signedOut(page);
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{
    paths:[{id:'q',code:'Q',name:'القدرات',sortOrder:1}],levels:[],subjects:[],
  }));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');

  await expect(page.getByRole('heading',{name:'حقق المئة في اختباراتك'})).toBeVisible();
  await page.getByRole('button',{name:'فتح القائمة'}).click();
  await expect(page.getByRole('navigation',{name:'قائمة التنقل الكاملة'})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'قائمة التنقل الكاملة'}).getByRole('link',{name:'اختبارات محاكية',exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/public-landing-mobile.png',fullPage:true});
});

test('public landing stays bounded on tablet and source-backed info pages are real routes',async({page})=>{
  await signedOut(page);
  await page.setViewportSize({width:820,height:1180});
  await page.goto('/');

  await expect(page.getByRole('heading',{name:'كل ما تحتاجه للتفوق'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'محطات التفوق الذكي في منصة المئة'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/public-landing-tablet.png',fullPage:true});
  await page.goto('/privacy');
  await expect(page.getByRole('heading',{name:'سياسة الخصوصية'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'بيانات الحساب'})).toBeVisible();
  await page.screenshot({path:'test-results/public-info-tablet.png',fullPage:true});
});

test('student dashboard restores the legacy workspace shell over real V2 routes',async({page})=>{
  test.setTimeout(120_000);
  await page.route('**/api/v1/auth/me',route=>json(route,{user:student}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/dashboard');

  await expect(page.getByRole('heading',{name:'مرحباً يا بطل! 👋'})).toBeVisible();
  await expect(page.getByTestId('student-today-focus')).toContainText('خطوتك اليوم');

  const studentMain=page.locator('main#overview');
  await expect(studentMain.locator('a[href="/notifications"]')).toBeVisible();
  await expect(studentMain.getByRole('region',{name:'اختصارات رحلة الطالب'})).toHaveCount(0);

  await page.getByRole('button',{name:'فتح قائمة لوحة الطالب'}).click();
  const navigation=page.getByRole('navigation',{name:'تنقل لوحة الطالب'});
  await expect(navigation).toBeVisible();
  await expect(page.getByTestId('student-menu-group-learning').getByRole('link')).toHaveText(['مساراتي','دوراتي','جلساتي']);
  await expect(page.getByTestId('student-menu-group-exams')).toContainText('الاختبارات');
  await expect(page.getByTestId('student-menu-group-tools')).toContainText('الأدوات');
  await expect(page.getByTestId('student-menu-group-support')).toContainText('الدعم');
  await expect(navigation.locator('a[href="/dashboard?tab=school-tests"]')).toBeVisible();
  await navigation.getByRole('link',{name:'جلساتي',exact:true}).click();
  await expect(page.locator('main#overview').locator('a[href="/classroom/join"]')).toBeVisible();
  await page.getByRole('button',{name:'فتح قائمة لوحة الطالب'}).click();

  await expect(page.getByText('هذه الوجهة ستُنقل من الواجهة المرجعية في مرحلتها.')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/student-dashboard-mobile-menu.png',fullPage:true});

  await page.getByRole('button',{name:'إغلاق قائمة لوحة الطالب'}).last().click();
  await page.setViewportSize({width:1440,height:1000});
  await expect(navigation).toBeVisible();
  await expect(page.locator('aside[aria-label="تنقل لوحة الطالب"]').getByText('طالب المئة',{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/student-dashboard-desktop.png',fullPage:true});
});


test('learner reporting entry opens the already-certified report without duplicating reporting authority',async({page})=>{
  test.setTimeout(120_000);
  await page.route('**/api/v1/auth/me',route=>json(route,{user:student}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{paths:[],subjects:[]}));
  await page.route('**/api/v1/reports/overview',route=>json(route,{scope:{kind:'student',studentCount:1,sampledStudentCount:1,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:true},assessment:{averageScore:0,passRate:0,passed:0,failed:0,resultCount:0,sampledResultCount:0,resultsTruncated:false,attemptCount:0,sampledAttemptCount:0,attemptsTruncated:false},weakestSkills:[]}));
  await page.route('**/api/v1/reports/results?page=1&limit=20',route=>json(route,{items:[],page:1,limit:20,total:0,hasMore:false}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/dashboard');
  await page.getByRole('button',{name:'فتح قائمة لوحة الطالب'}).click();
  const reportingEntry=page.getByTestId('student-menu-group-journey').getByRole('link',{name:'تقاريري',exact:true});
  await expect(reportingEntry).toBeVisible();
  await reportingEntry.click();
  await expect(page).toHaveURL(/\/dashboard\?tab=reports$/);
  await expect(page.getByRole('heading',{name:'تقارير الأداء'})).toBeVisible();
  await expect(page.getByText('قراءة سريعة للتقرير')).toBeVisible();
  await expect(page.getByText('لا توجد نتائج في النطاق الحالي.')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/ui4-reporting-entry-mobile.png',fullPage:true});
});


test('learner notifications preserve legacy entry states over canonical V2 authority',async({page})=>{
  await page.route('**/api/v1/auth/me',route=>json(route,{user:student}));
  await page.route('**/api/v1/notifications/me?page=1&limit=50',route=>json(route,{items:[],page:1,limit:50,total:0}));
  await page.route('**/api/v1/notifications/me/unread-count',route=>json(route,{unreadCount:0}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/notifications');

  await expect(page.getByTestId('learner-notification-inbox')).toBeVisible();
  await expect(page.getByRole('heading',{name:'الإشعارات'})).toBeVisible();
  await expect(page.getByText('لوحة الطالب / الدعم والمتابعة')).toBeVisible();
  await expect(page.getByText('لا توجد إشعارات جديدة')).toBeVisible();
  await expect(page.getByRole('region',{name:'قائمة الإشعارات'})).toContainText('لا توجد إشعارات');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/learner-notifications-mobile-empty.png',fullPage:true});

  await page.unroute('**/api/v1/notifications/me?page=1&limit=50');
  await page.unroute('**/api/v1/notifications/me/unread-count');
  await page.route('**/api/v1/notifications/me?page=1&limit=50',route=>json(route,{items:[{recipientUserId:student.id,id:'n-1',title:'اختبار جديد',body:'تمت إضافة اختبار جديد لك.',createdAt:'2026-10-01T00:00:00Z',readAt:null}],page:1,limit:50,total:1}));
  await page.route('**/api/v1/notifications/me/unread-count',route=>json(route,{unreadCount:1}));
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/notifications');
  await expect(page.getByText('1 جديد')).toBeVisible();
  await expect(page.getByRole('region',{name:'قائمة الإشعارات'})).toContainText('اختبار جديد');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/learner-notifications-desktop-unread.png',fullPage:true});
});

test('teacher root restores the legacy school workspace shell before smart classroom',async({page})=>{
  await page.route('**/api/v1/auth/me',route=>json(route,{user:teacher}));
  await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{personas:{platformTrainer:false,schoolTeacher:true},schools:[{schoolId:'school-1',schoolName:'مدرسة المئة',source:'membership',assignments:[{assignmentId:'a-1',classId:'class-1',className:'الصف الأول',subjectId:'subject-1',studentCount:24}]}]}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/school-teacher-dashboard');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();
  await expect(page.getByRole('heading',{name:'لوحة معلم المدرسة'})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'تنقل لوحة معلم المدرسة'})).toContainText('إدارة الحصص والجدول');
  const assignedClasses=page.getByRole('heading',{name:'فصولي المسندة وجدول الحصص',exact:true}).locator('../..');
  await expect(assignedClasses.getByText('الصف الأول',{exact:true})).toBeVisible();
  await expect(assignedClasses.getByText('24 طالب',{exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/ui5-teacher-workspace-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await expect(page.getByRole('navigation',{name:'تنقل لوحة معلم المدرسة'})).toBeVisible();
  await page.screenshot({path:'test-results/ui5-teacher-workspace-desktop.png',fullPage:true});
});

test('admin shell exposes every official UI-6 control panel on mobile and desktop',async({page})=>{
  await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/admin-dashboard');
  await expect(page.getByRole('heading',{name:'مركز إدارة منصة المئة'})).toBeVisible();
  await page.getByRole('button',{name:'فتح قائمة الإدارة'}).click();
  const nav=page.getByRole('navigation',{name:'تنقل لوحة الإدارة'});
  for(const label of ['نظرة عامة','إدارة المحتوى التعليمي','إدارة المسارات','مركز المهارات','مركز بنك الأسئلة','مركز الاختبارات','التجارة والصلاحيات','مركز الإشعارات','الفصل الذكي','إدارة الذكاء الاصطناعي','التقارير والتحليلات','مركز العمليات والتدقيق']){
    await expect(nav.getByText(label,{exact:true})).toBeVisible();
  }
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/ui6-admin-shell-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.reload();
  await expect(page.getByTestId('admin-dashboard-sidebar')).toBeVisible();
  await expect(page.getByRole('navigation',{name:'تنقل لوحة الإدارة'})).toBeVisible();
  await page.screenshot({path:'test-results/ui6-admin-shell-desktop.png',fullPage:true});
});

test('supervisor root restores legacy section hierarchy without inventing unsupported owner flows',async({page})=>{
  await page.route('**/api/v1/auth/me',route=>json(route,{user:supervisor}));
  await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[
    {schoolId:'school-1',schoolName:'مدرسة المئة',role:'supervisor',permissions:['SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_INTERVENTIONS_VIEW'],modules:['SCHOOL_CORE','REPORTING','SMART_CLASSROOM','SCHOOL_ASSESSMENTS'],source:'scope'},
  ]}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/supervisor-dashboard');
  await expect(page.getByRole('heading',{name:'لوحة الإشراف'})).toBeVisible();
  await expect(page.getByLabel('المدرسة')).toHaveValue('school-1');
  const nav=page.getByRole('navigation',{name:'أقسام لوحة المشرف'});
  const original=['الملخص العام','تعلم الطلاب وجاهزيتهم','الحصص المباشرة','الاختبارات والتحليل','المراقبة الحية','خريطة المهارات','تقارير الأداء'];
  expect((await nav.locator('button').allTextContents()).map(text=>text.trim())).toEqual(original);
  await expect(nav.locator('button:disabled')).toHaveCount(0);
  await expect(nav.getByRole('button',{name:'تعلم الطلاب وجاهزيتهم'})).toBeEnabled();
  await expect(nav.getByRole('button',{name:'تعلم الطلاب وجاهزيتهم'})).toHaveAttribute('aria-current','page');
  await expect(page.getByText('SUPERVISOR WORKSPACE')).toHaveCount(0);
  await expect(page.getByText('الصلاحيات الفعلية')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/ui5-supervisor-workspace-mobile.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await expect(nav).toBeVisible();
  await page.screenshot({path:'test-results/ui5-supervisor-workspace-desktop.png',fullPage:true});
});

test('supervisor and admin roots expose real scoped workspaces',async({page})=>{
  await page.route('**/api/v1/auth/me',route=>json(route,{user:supervisor}));
  await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[
    {schoolId:'school-1',schoolName:'مدرسة المئة',role:'supervisor',permissions:['SCHOOL_REPORTS_AGGREGATE_VIEW'],modules:['SCHOOL_CORE'],source:'scope'},
  ]}));
  await page.goto('/supervisor-dashboard');

  await expect(page.getByRole('heading',{name:'لوحة الإشراف'})).toBeVisible();
  await expect(page.getByLabel('المدرسة')).toHaveValue('school-1');
  await expect(page.getByLabel('المدرسة').locator('option')).toContainText(['مدرسة المئة']);
  await expect(page.getByRole('navigation',{name:'أقسام لوحة المشرف'}).getByRole('button',{name:'تعلم الطلاب وجاهزيتهم'})).toHaveAttribute('aria-current','page');
  const restrictedNav=page.getByRole('navigation',{name:'أقسام لوحة المشرف'});
  await expect(restrictedNav.getByRole('button',{name:'الحصص المباشرة',exact:true})).toBeDisabled();
  for(const label of ['الاختبارات والتحليل','المراقبة الحية']) await expect(restrictedNav.getByRole('button',{name:label,exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:/التدخلات والخطط العلاجية/})).toHaveCount(0);

  await page.unroute('**/api/v1/auth/me');
  await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));
  await page.goto('/admin-dashboard');

  await expect(page.getByRole('heading',{name:'مركز إدارة منصة المئة'})).toBeVisible();
  await expect(page.locator('main').getByRole('link',{name:/المحتوى التعليمي/})).toBeVisible();
  await expect(page.locator('main').getByRole('link',{name:/العمليات والتدقيق/})).toBeVisible();
  await expect(page.getByText('هذه الوجهة ستُنقل من الواجهة المرجعية في مرحلتها.')).toHaveCount(0);
});

test('trainer workspace persists created course drafts and scheduled sessions across reload', async ({ page }) => {
  const trainer = {
    id: 'trainer-ui-1', email: 'trainer@example.com', name: 'مدرب المنصة', status: 'active', avatarUrl: '', emailVerified: true,
    role: 'teacher', roles: ['teacher'],
  };
  const courses: any[] = [];
  const lessons: any[] = [];
  await page.route('**/api/v1/auth/me', route => json(route, { user: trainer }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'test-csrf' }));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', route => json(route, {
    paths: [{ id: 'p1', code: 'QUD', name: 'القدرات', sortOrder: 1, status: 'active' }],
    levels: [],
    subjects: [{ id: 's1', pathId: 'p1', code: 'QNT', name: 'كمي', sortOrder: 1, status: 'active' }],
    skills: [{ id: 'sk1', pathId: 'p1', subjectId: 's1', name: 'المهارات الكمية', kind: 'main', sortOrder: 1, parentSkillId: null }],
  }));
  await page.route('**/api/v1/content/trainer-scopes/me', route => json(route, {
    scopes: [{ id: 'sc1', userId: 'trainer-ui-1', pathId: 'p1', subjectId: 's1', permissions: { manageCourses: true, manageLessons: true, manageQuestions: true, manageAssessments: true } }],
    permissions: { manageCourses: true, manageLessons: true, manageQuestions: true, manageAssessments: true, manageSkills: false, manageTaxonomy: false },
  }));
  await page.route('**/api/v1/reports/trainer-overview', route => json(route, { overview: { completionRate: 80, attemptCount: 12, avgScore: 85, revenue: { available: false, reason: 'غير مفعلة' } } }));
  await page.route('**/api/v1/questions?*', route => json(route, { items: [], page: 1, limit: 50, total: 0, hasMore: false }));
  await page.route('**/api/v1/assessments?*', route => json(route, { items: [], page: 1, limit: 50, total: 0, hasMore: false }));
  await page.route('**/api/v1/learning-spaces/qa?*', route => json(route, { items: [], hasMore: false }));
  await page.route('**/api/v1/courses**', async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as any;
      const created = { id: `course-${courses.length + 1}`, title: body.title, pathId: body.pathId, subjectId: body.subjectId, status: 'draft', workflowStatus: 'draft', lessonCount: 0 };
      courses.unshift(created);
      return json(route, { course: created }, 201);
    }
    return json(route, { items: courses, page: 1, limit: 50, total: courses.length, hasMore: false });
  });
  await page.route('**/api/v1/lessons/*', async route => {
    if (route.request().method() === 'DELETE') {
      const id = route.request().url().split('/').pop();
      const idx = lessons.findIndex(l => l.id === id);
      if (idx >= 0) lessons.splice(idx, 1);
      return json(route, { deleted: true });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/lessons**', async route => {
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as any;
      const created = { id: `lesson-${lessons.length + 1}`, title: body.title, type: body.type || 'zoom', durationSeconds: body.durationSeconds || 3600, workflowStatus: 'draft' };
      lessons.unshift(created);
      return json(route, { lesson: created }, 201);
    }
    return json(route, { lessonType: new URL(route.request().url()).searchParams.get('lessonType'), items: lessons, page: 1, limit: 20, total: lessons.length, hasMore: false });
  });
  await page.goto('/trainer-dashboard');

  await expect(page.getByRole('heading', { name: 'لوحة مدرب المنصة' })).toBeVisible();

  // Create a course draft
  await page.getByRole('button', { name: 'دوراتي ومساراتي' }).click();
  await page.getByRole('button', { name: 'إنشاء دورة جديدة' }).click();
  await page.locator('form input[type="text"]').first().fill('دورة اختبارات القدرات المكثفة 2026');
  await page.locator('select').filter({ has: page.locator('option', { hasText: 'المهارات الكمية' }) }).last().selectOption('sk1');
  await page.getByRole('button', { name: 'حفظ في الخادم' }).click();
  await expect(page.getByRole('heading', { name: 'دورة اختبارات القدرات المكثفة 2026' })).toBeVisible();

  // Schedule a new live session
  await page.getByRole('button', { name: 'اللقاءات المباشرة' }).click();
  await page.getByRole('button', { name: 'جدولة لقاء جديد' }).first().click();
  await page.locator('form input[type="text"]').first().fill('ورشة قياس المتقدمة');
  await page.locator('select').filter({ has: page.locator('option', { hasText: 'المهارات الكمية' }) }).last().selectOption('sk1');
  await page.getByRole('button', { name: 'تأكيد الجدولة' }).click();
  await expect(page.getByRole('heading', { name: 'ورشة قياس المتقدمة' })).toBeVisible();

  // Reload page and confirm persistence
  await page.reload();
  await expect(page.getByRole('heading', { name: 'لوحة مدرب المنصة' })).toBeVisible();

  // Verify created course draft persists in Tab 2
  await page.getByRole('button', { name: 'دوراتي ومساراتي' }).click();
  await expect(page.getByRole('heading', { name: 'دورة اختبارات القدرات المكثفة 2026' })).toBeVisible();

  // Navigate to live sessions tab and verify scheduled session persists
  await page.getByRole('button', { name: 'اللقاءات المباشرة' }).click();
  await expect(page.getByRole('heading', { name: 'ورشة قياس المتقدمة' })).toBeVisible();

  // Cancel/delete session
  await page.getByTitle('حذف اللقاء').first().click();
  await expect(page.getByText('تم حذف اللقاء "ورشة قياس المتقدمة".')).toBeVisible();
});

// Presentation fixture only; not a Go/PostgreSQL integration certificate.
for (const width of [390, 820, 1440]) {
  test(`homepage preserves all server-returned paths at ${width}px`, async ({page}) => {
    test.setTimeout(60_000);
    await signedOut(page);
    await page.setViewportSize({width,height:1000});
    await page.route('**/api/v1/taxonomy/bootstrap?phase=core', route => json(route, {
      paths: Array.from({length:8},(_,i)=>({id:`path-${i}`,code:`P${i}`,name:`مسار اختبار ${i}`,description:'',sortOrder:i})),subjects:[],
    }));
    await page.goto('/');
    await expect(page.getByRole('heading',{name:'مسار اختبار 7',exact:true})).toBeVisible();
    await expect(page.locator('main a[href^="/category/path-"]')).toHaveCount(8);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`test-results/homepage-all-paths-${width}.png`,fullPage:true});
  });
}
