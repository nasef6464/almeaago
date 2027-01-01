import { expect, test } from '@playwright/test';

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required when COMMERCE_LIVE=1`);
  return value;
};

test.describe('COM-01 Live Go/PostgreSQL Commerce Browser Journey (zero mocks)', () => {
  test.skip(process.env.COMMERCE_LIVE !== '1', 'isolated Go and PostgreSQL live fixture required');

  test('purchase from course -> discount -> checkout -> admin review -> course unlock/isolation -> refund revoke -> voucher redeem', async ({
    page,
    browser,
    baseURL,
  }) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(60_000);

    const adminEmail = env('COMMERCE_ADMIN_EMAIL');
    const student1Email = env('COMMERCE_STUDENT1_EMAIL');
    const student2Email = env('COMMERCE_STUDENT2_EMAIL');
    const password = env('COMMERCE_PASSWORD');
    const courseId = env('COMMERCE_COURSE_ID');
    const courseProductId = env('COMMERCE_COURSE_PRODUCT_ID');
    const membershipProductId = env('COMMERCE_MEMBERSHIP_PRODUCT_ID');
    const paidLessonId = env('COMMERCE_PAID_LESSON_ID');
    const origin = baseURL || 'http://127.0.0.1:5173';

    // Separate real browser contexts for Admin and Student 2 (zero page.route mocks anywhere)
    const adminContext = await browser.newContext({ baseURL: origin });
    const student2Context = await browser.newContext({ baseURL: origin });
    const adminPage = await adminContext.newPage();
    const student2Page = await student2Context.newPage();
    adminPage.setDefaultTimeout(20_000);
    student2Page.setDefaultTimeout(20_000);

    try {
      // 1. Authenticate Student 1, Admin, Student 2 via real /api/v1/auth/login
      const s1Login = await page.request.post('/api/v1/auth/login', {
        data: { email: student1Email, password },
      });
      expect(s1Login.status()).toBe(200);

      const adminLogin = await adminPage.request.post('/api/v1/auth/login', {
        data: { email: adminEmail, password },
      });
      expect(adminLogin.status()).toBe(200);

      const s2Login = await student2Page.request.post('/api/v1/auth/login', {
        data: { email: student2Email, password },
      });
      expect(s2Login.status()).toBe(200);

      // Verify paid lesson is initially locked (403) for both Student 1 and Student 2
      expect(
        (await page.request.get(`/api/v1/learning-spaces/courses/${courseId}/lessons/${paidLessonId}`)).status(),
      ).toBe(403);
      expect(
        (await student2Page.request.get(`/api/v1/learning-spaces/courses/${courseId}/lessons/${paidLessonId}`)).status(),
      ).toBe(403);

      // 2. The course's real offer is the sole entry point into checkout.
      await page.goto(`/course/${courseId}`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'شراء الدورة الآن' }).click();
      expect(new URL(page.url()).searchParams.get('courseId')).toBe(courseId);
      const offer = await page.request.get(`/api/v1/commerce/access/courses/${courseId}`);
      expect(offer.status()).toBe(200);
      expect((await offer.json()).access.productId).toBe(courseProductId);
      await expect(page.getByRole('heading', { name: /طلب شراء/ })).toBeVisible();

      // 3. Admin creates SAVE20 (20% off) on /admin-dashboard/commerce -> persists across reload
      await adminPage.goto('/admin-dashboard/commerce', { waitUntil: 'domcontentloaded' });
      await expect(adminPage.getByRole('heading', { name: 'المنتجات والخصومات وطلبات الدفع' })).toBeVisible();
      await adminPage.getByLabel('كود الخصم الإداري').fill('SAVE20');
      await adminPage.getByLabel('نسبة الخصم').fill('20');
      await adminPage.getByRole('button', { name: 'إنشاء الخصم' }).click();
      await expect(adminPage.getByText('تم إنشاء كود الخصم من Commerce.')).toBeVisible();
      await adminPage.reload({ waitUntil: 'domcontentloaded' });
      await expect(adminPage.getByText('SAVE20', { exact: true }).first()).toBeVisible();

      // 4. Student 1 applies SAVE20, picks transfer, submits -> persists as pending across reload
      await page.getByLabel('كود الخصم').fill('SAVE20');
      await page.getByRole('button', { name: 'تطبيق' }).click();
      await expect(page.getByText('تم تطبيق الكوبون (SAVE20)', { exact: false })).toBeVisible();

      await page.getByLabel('وسيلة الدفع').selectOption('transfer');
      await page.getByPlaceholder('اسم صاحب الحساب المحول منه (اختياري)').fill('طالب المشتريات');
      await page.getByLabel('بنك المحوّل').selectOption('مصرف الراجحي');
      await page.getByPlaceholder('رقم مرجع التحويل أو آخر 4 أرقام من الحساب (اختياري)').fill('LIVE-REF-2026');
      await page.getByPlaceholder('https://...').fill('https://example.invalid/live-receipt.png');

      const checkoutRes = page.waitForResponse(
        (r) => r.url().includes('/api/v1/commerce/checkout/requests') && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'تأكيد إرسال طلب التحويل البنكي' }).click();
      expect((await checkoutRes).status()).toBe(201);

      const statusCard = page.getByTestId('payment-request-status');
      await expect(statusCard).toBeVisible();
      await expect(statusCard).toContainText('طلب الدفع قيد المراجعة والاعتماد');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('payment-request-status')).toBeVisible();
      await expect(page.getByTestId('payment-request-status')).toContainText('LIVE-REF-2026');

      // 5. Admin reloads /admin-dashboard/commerce and approves pending payment with evidence
      await adminPage.reload({ waitUntil: 'domcontentloaded' });
      const pendingSection = adminPage
        .locator('section')
        .filter({ has: adminPage.getByText('طلبات الدفع المعلقة') });
      const pendingRow = pendingSection.getByRole('article').filter({ hasText: 'LIVE-REF-2026' }).first();
      await expect(pendingRow).toBeVisible();

      adminPage.once('dialog', (d) => void d.accept('bank-ref-live-7788'));
      const approveRes = adminPage.waitForResponse(
        (r) => r.url().includes('/api/v1/commerce/admin/payment-requests/') && r.url().endsWith('/review'),
      );
      await pendingRow.getByRole('button', { name: 'اعتماد', exact: true }).click();
      expect((await approveRes).status()).toBe(200);
      await expect(adminPage.getByText('تم اعتماد الطلب وإنشاء صلاحية الوصول من الخادم.')).toBeVisible();

      await adminPage.reload({ waitUntil: 'domcontentloaded' });
      const settledSection = adminPage
        .locator('section')
        .filter({ has: adminPage.getByText('المدفوعات والانعكاسات الموثقة') });
      const paidRow = settledSection.getByRole('article').filter({ hasText: 'LIVE-REF-2026' }).first();
      await expect(paidRow).toBeVisible();
      await expect(paidRow).toContainText('الحالة paid');

      // 6. Student 1 accesses paid course -> unlocked! Student 2 -> still locked (403)!
      const summaryRes = await page.request.get(`/api/v1/commerce/access/courses/${courseId}`);
      expect(summaryRes.status()).toBe(200);
      expect((await summaryRes.json()).access.allowed).toBe(true);

      await page.goto(`/learning/courses/${courseId}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('course-commerce-lock')).toHaveCount(0);
      const openLessonsBtn = page.getByRole('button', { name: 'فتح قائمة الدروس' });
      if (await openLessonsBtn.isVisible().catch(() => false)) {
        await openLessonsBtn.click();
      }
      const paidLessonBtn = page.getByRole('button', { name: /الدرس المدفوع الحي/ });
      await expect(paidLessonBtn).toBeEnabled();
      await paidLessonBtn.click();
      await expect(page.getByText('محتوى الدرس المدفوع الحي')).toBeVisible();

      await student2Page.goto(`/learning/courses/${courseId}`, { waitUntil: 'domcontentloaded' });
      await expect(student2Page.getByTestId('course-commerce-lock')).toBeVisible();
      expect(
        (await student2Page.request.get(`/api/v1/learning-spaces/courses/${courseId}/lessons/${paidLessonId}`)).status(),
      ).toBe(403);

      // 7. Admin records full refund -> reloads -> refunded; Student 1 reloads course -> locked again!
      const refundRes = adminPage.waitForResponse(
        (r) => r.url().includes('/api/v1/commerce/admin/payment-requests/') && r.url().endsWith('/reversal'),
      );
      await paidRow.getByRole('button', { name: 'تسجيل استرداد كامل' }).click();
      // Evidence entry is the shared in-page InputDialog, not a browser prompt.
      for (const answer of ['re_live_7788', 'tap dashboard refund live 7788']) {
        await adminPage.getByTestId('input-dialog-field').fill(answer);
        await adminPage.getByTestId('input-dialog-confirm').click();
      }
      expect((await refundRes).status()).toBe(200);
      await expect(adminPage.getByText('تم تسجيل الاسترداد الكامل وإلغاء الوصول المرتبط بالدفع.')).toBeVisible();

      await adminPage.reload({ waitUntil: 'domcontentloaded' });
      await expect(settledSection.getByRole('article').filter({ hasText: 'LIVE-REF-2026' }).first()).toContainText(
        'تم عكس البيع: refunded',
      );

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('course-commerce-lock')).toBeVisible();
      const revokedSummary = await page.request.get(`/api/v1/commerce/access/courses/${courseId}`);
      expect((await revokedSummary.json()).access.allowed).toBe(false);

      // 8. Admin creates ACCESS-LIVE-2026 voucher -> Student 1 redeems on /pricing#vouchers -> access restored!
      await adminPage.getByLabel('كود التفعيل الإداري').fill('ACCESS-LIVE-2026');
      await adminPage.getByLabel('باقة كود التفعيل').selectOption(membershipProductId);
      await adminPage.getByLabel('عدد استخدامات كود التفعيل').fill('3');
      await adminPage.getByLabel('انتهاء كود التفعيل').fill('2027-12-31T18:00');
      const codeRes = adminPage.waitForResponse(
        (r) => r.url().endsWith('/api/v1/commerce/admin/access-codes') && r.request().method() === 'POST',
      );
      await adminPage.getByRole('button', { name: 'إنشاء كود تفعيل' }).click();
      expect((await codeRes).status()).toBe(201);
      await expect(adminPage.getByText('تم إنشاء كود التفعيل.')).toBeVisible();

      await page.goto('/pricing#vouchers', { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/redeem$/);
      await page.getByRole('textbox', { name: 'كود التفعيل' }).fill('ACCESS-LIVE-2026');
      const redeemRes = page.waitForResponse(
        (r) => r.url().endsWith('/api/v1/commerce/access-codes/redeem') && r.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'تفعيل الكود' }).click();
      expect((await redeemRes).status()).toBe(200);
      await expect(page.getByText('تم تفعيل رمز الوصول بنجاح. أصبح المحتوى المصرح به متاحاً لحسابك.')).toBeVisible();

      await page.goto(`/learning/courses/${courseId}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('course-commerce-lock')).toHaveCount(0);
      if (await openLessonsBtn.isVisible().catch(() => false)) {
        await openLessonsBtn.click();
      }
      await page.getByRole('button', { name: /الدرس المدفوع الحي/ }).click();
      await expect(page.getByText('محتوى الدرس المدفوع الحي')).toBeVisible();
    } finally {
      await adminContext.close();
      await student2Context.close();
    }
  });
});

// No intercepted auth or content requests. Runs against the real Go handlers
// and isolated PostgreSQL schema provisioned by TestCommerceLiveBrowserJourneyPostgres.
test.describe('public course access (real stack)', () => {
  test.skip(process.env.COMMERCE_LIVE !== '1', 'isolated Go and PostgreSQL live fixture required');

  test('public course access — guest, paid preview, role isolation and responsive navigation', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const paidCourse = env('COMMERCE_COURSE_ID');
    const paidLesson = env('COMMERCE_PAID_LESSON_ID');
    const preview = env('COMMERCE_PREVIEW_LESSON_ID');
    const freeCourse = env('COMMERCE_FREE_COURSE_ID');
    const freeLesson = env('COMMERCE_FREE_LESSON_ID');
    const lessonURL = (course: string, lesson: string) => '/api/v1/learning-spaces/courses/' + course + '/lessons/' + lesson;
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

    const guestPaid = await page.request.get(lessonURL(paidCourse, paidLesson));
    expect(guestPaid.status()).toBe(403);
    expect(await guestPaid.text()).not.toContain('محتوى الدرس المدفوع الحي');
    const guestPreview = await page.request.get(lessonURL(paidCourse, preview));
    expect(guestPreview.status()).toBe(200);
    expect(guestPreview.headers()['cache-control']).toBe('private, no-store');
    const guestFree = await page.request.get(lessonURL(freeCourse, freeLesson));
    expect(guestFree.status()).toBe(200);
    expect(await guestFree.text()).toContain('محتوى الدرس المجاني الكامل');
    expect((await page.request.get(lessonURL(freeCourse, paidLesson))).status()).toBe(404);
    const freeCourseResponse = await page.request.get('/api/v1/learning-spaces/courses/' + freeCourse);
    expect(freeCourseResponse.status()).toBe(200);
    const { course: freeProjection } = await freeCourseResponse.json();
    const placementsQuery = new URLSearchParams({ slot: 'course', pathId: freeProjection.pathId, subjectId: freeProjection.subjectId, courseId: freeCourse, lessonId: freeLesson, page: '1', limit: '30' });
    const placementsResponse = await page.request.get('/api/v1/assessment-placements/available?' + placementsQuery.toString());
    expect(placementsResponse.status()).toBe(200);
    expect((await placementsResponse.json()).items).toEqual([]);
    const guestWrite = await page.request.post('/api/v1/learning-progress/lessons/' + freeLesson + '/complete', { data: { contextType: 'course', courseId: freeCourse } });
    expect([401, 403]).toContain(guestWrite.status());

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/course/' + paidCourse);
    await expect(page.getByTestId('course-access-label')).toHaveText('دورة مدفوعة');
    await expect(page.getByRole('button', { name: 'شراء الدورة الآن' })).toBeVisible();
    await page.getByRole('button', { name: 'مشاهدة المعاينة المجانية', exact: true }).click();
    await expect(page.getByTestId('legacy-course-player')).toBeVisible();
    await expect(page.getByText('محتوى المعاينة المجانية الحي', { exact: true })).toBeVisible();
    await expect(page.getByTestId('course-commerce-lock')).toContainText('هذه الدورة مدفوعة');
    await expect(page.getByText('تعذر تنفيذ الطلب', { exact: false })).toHaveCount(0);
    await page.getByRole('button', { name: 'فتح قائمة الدروس' }).click();
    await expect(page.getByRole('button', { name: /الدرس المدفوع الحي/ })).toBeDisabled();
    await page.getByRole('button', { name: 'طي فهرس الدروس' }).click();
    await expect(page.getByRole('button', { name: 'تحديد كمكتمل' })).toHaveCount(0);
    await expect.poll(overflow).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('guest-paid-preview-390.png'), fullPage: true });

    await page.goto('/course/' + freeCourse);
    await expect(page.getByTestId('course-access-label')).toHaveText('دورة مجانية');
    await expect(page.getByTestId('course-price-label')).toHaveText('مجاناً');
    await page.getByRole('button', { name: /ابدأ التعلم الآن|متابعة التعلم/ }).click();
    await expect(page.getByText('محتوى الدرس المجاني الكامل', { exact: true })).toBeVisible();
    await expect(page.getByText('وضع المشاهدة', { exact: true })).toBeVisible();
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: width === 820 ? 1180 : 900 });
      await page.reload();
      await expect(page.getByText('محتوى الدرس المجاني الكامل', { exact: true })).toBeVisible();
      await expect.poll(overflow).toBe(true);
      await expect(page.getByText('تعذر تنفيذ الطلب', { exact: false })).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath('guest-free-' + width + '.png'), fullPage: true });
    }

    // Authenticate via the actual login dialog, then open the same public course
    // as a non-student. The admin role must not implicitly unlock paid lessons.
    await page.goto('/login');
    await page.locator('#smart-login-input').fill(env('COMMERCE_ADMIN_EMAIL'));
    await page.locator('#smart-login-password').fill(env('COMMERCE_PASSWORD'));
    const loginResponse = page.waitForResponse(response => response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST');
    await page.locator('#smart-login-submit').click();
    expect((await loginResponse).status()).toBe(200);
    await page.goto('/course/' + freeCourse + '?learn=1&lesson=' + freeLesson);
    await expect(page.getByText('محتوى الدرس المجاني الكامل', { exact: true })).toBeVisible();
    await expect(page.getByText('وضع المشاهدة', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'تحديد كمكتمل' })).toHaveCount(0);
    expect((await page.request.get(lessonURL(paidCourse, paidLesson))).status()).toBe(403);
  });
});

test.describe('public course access — real video controls', () => {
  test.skip(process.env.COMMERCE_LIVE !== '1' || !process.env.COMMERCE_FREE_VIDEO_ID, 'requires deterministic local video fixture');
  for (const width of [390, 820]) {
    test('public course access — video playback and interactive question at ' + width, async ({ page }, testInfo) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1180 });
      const courseId = env('COMMERCE_FREE_COURSE_ID');
      const videoId = env('COMMERCE_FREE_VIDEO_ID');
      let progressWrites = 0;
      page.on('request', request => {
        if (request.url().includes('/api/v1/learning-progress/') && request.method() !== 'GET') progressWrites++;
      });
      const playerRoute = width === 390 ? '/course/' + courseId + '?learn=1&lesson=' + videoId : '/learning/courses/' + courseId + '?lesson=' + videoId;
      await page.goto(playerRoute);
      await expect(page.getByTestId('legacy-course-player')).toBeVisible();
      const siteHeader = page.locator('header').filter({ has: page.locator('[aria-label="فتح البحث"]') });
      await expect(siteHeader).toHaveCount(0);
      await expect(page.locator('footer')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'المساعد الذكي الصوتي' })).toHaveCount(0);
      await expect(page.getByRole('complementary', { name: 'تواصل معنا عبر واتساب' })).toHaveCount(0);
      const video = page.getByTestId('lesson-video');
      await expect(video).toBeVisible();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
      const player = page.locator('.almeaa-video-player');
      await player.hover();
      const play = player.locator('.plyr__controls [data-plyr="play"]');
      await expect(play).toBeVisible();
      await play.click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.25);
      await player.hover();
      await play.click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
      for (const name of ['play', 'rewind', 'fast-forward', 'settings', 'fullscreen', 'mute']) {
        // Plyr also uses data-plyr="settings" for nested menu items.
        const control = player.locator('.plyr__controls button[data-plyr="' + name + '"]:not([role="menuitem"])');
        await expect(control).toHaveCount(1);
        await expect(control).toBeVisible();
        const box = await control.boundingBox();
        const outer = await player.boundingBox();
        expect(box).not.toBeNull();
        expect(outer).not.toBeNull();
        expect(box!.x).toBeGreaterThanOrEqual(outer!.x - 1);
        expect(box!.x + box!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 1);
      }
      await player.locator('.plyr__controls [data-plyr="mute"]').click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
      const settings = player.locator('.plyr__controls button[data-plyr="settings"]:not([role="menuitem"])');
      await settings.click();
      await expect(settings).toHaveAttribute('aria-expanded', 'true');
      await player.getByRole('menuitem', { name: /سرعة التشغيل/ }).click();
      await player.getByRole('menuitemradio', { name: /^1\.5/ }).click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.5);
      // Reset speed to keep timing assertions deterministic.
      await video.evaluate((v: HTMLVideoElement) => { v.playbackRate = 1; });
      if (await settings.getAttribute('aria-expanded') === 'true') await settings.click();
      await page.screenshot({ path: testInfo.outputPath('video-controls-' + width + '.png'), fullPage: true });
      await player.locator('.plyr__controls [data-plyr="fast-forward"]').click();
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(9);
      await play.click();
      await expect(player.getByText('ما نتيجة اثنين زائد اثنين؟')).toBeVisible({ timeout: 15_000 });
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
      const dialog = player.getByRole('dialog', { name: 'سؤال تفاعلي أثناء الدرس' });
      await expect(dialog).toBeVisible();
      const options = dialog.getByRole('button');
      await expect(options).toHaveCount(4);
      for (const option of await options.all()) {
        await expect(option).toBeInViewport({ ratio: 0.95 });
      }
      const answer = dialog.getByRole('button', { name: /أربعة/ });
      await page.screenshot({ path: testInfo.outputPath('video-question-' + width + '.png'), fullPage: true });
      await answer.click();
      await expect(player.getByText('أحسنت! إجابة صحيحة وممتازة.')).toBeVisible();
      await expect(player.getByText('ما نتيجة اثنين زائد اثنين؟')).toHaveCount(0);
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
      expect(progressWrites).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
      await page.getByRole('button', { name: 'الرجوع لتفاصيل الدورة' }).click();
      await expect(page.getByTestId('course-access-label')).toHaveText('دورة مجانية');
      await expect(siteHeader).toBeVisible();
      await expect(page.locator('footer')).toBeAttached();
      await page.goto('/learning/courses/' + courseId + '?overview=1');
      await expect(page.getByTestId('course-access-label')).toHaveText('دورة مجانية');
      await expect(siteHeader).toBeVisible();
    });
  }
});

test('public course access — authenticated checkpoint grading and independent foundation context', async ({page}) => {
  test.skip(process.env.COMMERCE_LIVE !== '1' || !process.env.CHECKPOINT_TOPIC_ID, 'requires isolated checkpoint fixture');
  test.setTimeout(120_000);
  await page.setViewportSize({width: 1440, height: 900});
  const courseId = env('COMMERCE_FREE_COURSE_ID');
  const lessonId = env('COMMERCE_FREE_VIDEO_ID');
  const topicId = env('CHECKPOINT_TOPIC_ID');
  const lessonURL = `/api/v1/learning-spaces/courses/${courseId}/lessons/${lessonId}`;
  const foundationURL = `/api/v1/learning-spaces/foundation/${topicId}/lessons/${lessonId}`;
  const completeURL = `/api/v1/learning-progress/lessons/${lessonId}/complete`;
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(env('COMMERCE_STUDENT1_EMAIL'));
  await page.locator('#smart-login-password').fill(env('COMMERCE_PASSWORD'));
  const login = page.waitForResponse(r => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  const csrfResponse = await page.request.get('/api/v1/auth/csrf');
  expect(csrfResponse.status()).toBe(200);
  const csrf = (await csrfResponse.json()).csrfToken;
  const headers = {'X-CSRF-Token': csrf};
  page.on('request', request => {
    if (request.url().includes('/interactive-answers/submit')) headers['X-CSRF-Token'] = request.headers()['x-csrf-token'] || headers['X-CSRF-Token'];
  });
  const me = await page.request.get('/api/v1/auth/me');
  const accountId = (await me.json()).user.id;
  const courseLesson = await page.request.get(lessonURL);
  const foundationLesson = await page.request.get(foundationURL);
  expect(courseLesson.status()).toBe(200); expect(foundationLesson.status()).toBe(200);
  expect(await courseLesson.text()).not.toContain('correctOptionIndex');
  expect(await foundationLesson.text()).not.toContain('correctOptionIndex');
  const courseContext = {contextType:'course', courseId};
  const foundationContext = {contextType:'foundation', topicId};
  const complete = (data: object) => page.request.post(completeURL,{headers,data});
  expect((await complete(courseContext)).status()).toBe(409);
  expect((await complete(foundationContext)).status()).toBe(409);
  expect((await page.request.post(lessonURL+'/interactive-answers',{headers,data:{accountId,questionIds:['local-question']}})).status()).toBe(400);
  await page.goto(`/learning/courses/${courseId}?lesson=${lessonId}`);
  const video = page.getByTestId('lesson-video');
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement)=>v.readyState)).toBeGreaterThanOrEqual(2);
  await video.evaluate((v: HTMLVideoElement) => { v.currentTime=12.5; });
  const dialog = page.getByRole('dialog',{name:'سؤال تفاعلي أثناء الدرس'});
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('button', {name: 'إغلاق قائمة الدروس'})).toBeVisible();
  const answer = dialog.getByRole('button', {name: /أربعة/});
  await answer.focus();
  await page.setViewportSize({width: 820, height: 1180});
  await expect(page.getByRole('button', {name: 'فتح قائمة الدروس'})).toBeVisible();
  await expect(answer).toBeFocused();
  await answer.click({trial: true});
  await page.screenshot({path: 'test-results/course-checkpoint-resize-real-tablet.png'});
  await dialog.getByRole('button',{name:/ثلاثة/}).click();
  await expect(dialog.getByText('إجابة غير صحيحة.',{exact:false})).toBeVisible();
  expect((await complete(courseContext)).status()).toBe(409);
  await dialog.getByRole('button',{name:/أربعة/}).click();
  await expect(dialog.getByText('أحسنت!',{exact:false})).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('تم إجابة 1 من 1')).toBeVisible();
  headers['X-CSRF-Token'] = (await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  expect((await complete(courseContext)).status()).toBe(200);
  expect((await complete(foundationContext)).status()).toBe(409);
  const foundationResults = await page.request.get(foundationURL+'/interactive-answers');
  expect((await foundationResults.json()).answeredQuestionIds).toEqual([]);
  await page.goto(`/learning?pathId=${env('CHECKPOINT_PATH_ID')}&subjectId=${env('CHECKPOINT_SUBJECT_ID')}&tab=foundation&topic=${topicId}`);
  await page.getByRole('button',{name:'فتح الدرس: فيديو مجاني حي'}).click();
  const fv = page.getByTestId('lesson-video');
  await expect(fv).toBeVisible();
  await expect.poll(()=>fv.evaluate((v:HTMLVideoElement)=>v.readyState)).toBeGreaterThanOrEqual(2);
  await fv.evaluate((v: HTMLVideoElement)=>{v.currentTime=12.5;});
  const fd = page.getByRole('dialog',{name:'سؤال تفاعلي أثناء الدرس'});
  await expect(fd).toBeVisible();
  await fd.getByRole('button',{name:/أربعة/}).click();
  await expect(fd.getByText('أحسنت!',{exact:false})).toBeVisible();
  await expect(fd).toHaveCount(0);
  expect((await complete(foundationContext)).status()).toBe(200);
  const restored = await page.request.get(foundationURL+'/interactive-answers');
  expect((await restored.json()).answeredQuestionIds).toEqual(['local-question']);
});

test('admin path inventory exact scope and canonical creation journeys', async ({page,browser,baseURL}) => {
  test.skip(process.env.COMMERCE_LIVE!=='1'||process.env.COMMERCE_ADMIN_PATH_DATA!=='1'||!baseURL?.startsWith('http://127.0.0.1:'),'isolated loopback admin inventory fixture only');
  test.setTimeout(180_000);
  const path=env('CHECKPOINT_PATH_ID'),subject=env('CHECKPOINT_SUBJECT_ID');
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(env('COMMERCE_ADMIN_EMAIL'));
  await page.locator('#smart-login-password').fill(env('COMMERCE_PASSWORD'));
  const auth=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await auth).status()).toBe(200);
  const pathUrl=(pathTab:string,subjectTab?:string)=>'/admin-dashboard/taxonomy?'+new URLSearchParams({path,pathTab,...subjectTab?{subject,subjectTab}:{}});
  await page.goto(pathUrl('packages'));
  await expect(page.getByText('AP-A 1',{exact:true})).toBeVisible();
  await expect(page.getByText('AP-A 101',{exact:true})).toBeVisible();
  await expect(page.getByText('AP-B 105',{exact:true})).toHaveCount(0);
  const packageCard=page.getByText('AP-A 1',{exact:true}).locator('xpath=../..');
  await expect(packageCard).toContainText('12.99 SAR');
  const page1=await page.request.get('/api/v1/commerce/products?productType=package&limit=100&page=1&pathId='+path);
  expect(page1.status()).toBe(200);
  const first=await page1.json();expect(first.items.length).toBe(100);expect(first.hasMore).toBe(true);
  const page2=await page.request.get('/api/v1/commerce/products?productType=package&limit=100&page=2&pathId='+path);
  expect(page2.status()).toBe(200);expect((await page2.json()).items.some((x:{code:string})=>x.code==='AP-A-1')).toBe(true);
  const invalid=await page.request.get('/api/v1/commerce/products?productType=package&pathId=bad');expect(invalid.status()).toBe(400);
  // Do not silently coerce invalid prices; create only a disposable synthetic product.
  await page.getByRole('button',{name:'إنشاء باقة مسار',exact:true}).click();
  await page.getByLabel('السعر بالهللة').fill('0');
  let posts=0;page.on('request',r=>{if(r.url().endsWith('/api/v1/commerce/products')&&r.method()==='POST')posts++;});
  await page.getByRole('button',{name:'إنشاء وتفعيل الباقة'}).click();
  await expect(page.getByText('أدخل سعرًا صحيحًا موجبًا بالهللة.')).toBeVisible();expect(posts).toBe(0);
  await page.getByLabel('السعر بالهللة').fill('1299');
  const scopeRows=page.getByTestId('package-scope-row');
  await scopeRows.nth(0).getByRole('combobox').selectOption(subject);
  await scopeRows.nth(0).getByLabel('التأسيس',{exact:true}).check();
  await scopeRows.nth(0).getByLabel('المكتبة',{exact:true}).check();
  await page.getByRole('button',{name:'إضافة نطاق آخر',exact:true}).click();
  await scopeRows.nth(1).getByRole('combobox').selectOption({label:'مادة شقيقة تجريبية'});
  const sibling=await scopeRows.nth(1).getByRole('combobox').inputValue();
  await scopeRows.nth(1).getByLabel('جميع المحتويات',{exact:true}).check();
  await page.getByRole('button',{name:'إضافة نطاق آخر',exact:true}).click();
  await scopeRows.nth(2).getByLabel('المحاكيات',{exact:true}).check();
  await expect(scopeRows.nth(2).getByRole('combobox').locator('option').filter({hasText:'مادة خارج المسار'})).toHaveCount(0);
  const create=page.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/products')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'إنشاء وتفعيل الباقة'}).click();
  const response=await create;expect(response.status()).toBe(201);
  const created=(await response.json()).product;expect(created.priceMinor).toBe(1299);
  expect(created.package.items).toEqual(expect.arrayContaining([
    expect.objectContaining({scopeType:'subject',subjectId:subject,contentType:'foundation'}),
    expect.objectContaining({scopeType:'subject',subjectId:subject,contentType:'library'}),
    expect.objectContaining({scopeType:'subject',subjectId:sibling,contentType:''}),
    expect.objectContaining({scopeType:'path',pathId:path,contentType:'mock_exams'})
  ]));
  expect(created.package.items).toHaveLength(4);
  console.log('ACTUAL_PACKAGE_COMPOSER_MULTI_SCOPE');
  await page.goto(pathUrl('subjects','library'));
  await expect(page.getByText('ملف A 1',{exact:true})).toBeVisible();
  await expect(page.getByText('ملف A 101',{exact:true})).toBeVisible();
  await expect(page.getByText('ملف شقيق 2',{exact:true})).toHaveCount(0);
  await expect(page.getByText('ملف خارجي 105',{exact:true})).toHaveCount(0);
  await page.getByRole('link',{name:'إضافة ملف للمكتبة'}).click();
  await expect(page).toHaveURL(/createLibrary=1/);
  await expect(page.getByRole('combobox',{name:'المسار *',exact:true})).toHaveValue(path);
  await expect(page.getByRole('combobox',{name:'المادة *',exact:true})).toHaveValue(subject);
  await page.getByLabel('العنوان *',{exact:true}).fill('ملف جديد من المسار');
  await page.getByRole('combobox',{name:'النوع',exact:true}).selectOption('link');
  await page.getByPlaceholder('https://...').fill('https://example.invalid/path-library');
  await page.getByLabel('مهارة حصر تجريبية',{exact:true}).check();
  const librarySave=page.waitForResponse(r=>r.url().endsWith('/api/v1/library')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ',exact:true}).click();
  expect((await librarySave).status()).toBe(201);
  await page.goto(pathUrl('subjects','foundation'));
  await expect(page.getByText('موضوع حصر 101',{exact:true})).toBeVisible();
  await page.goto(pathUrl('mockExams'));
  await expect(page.getByText('تدريب محاكاة عادي',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'إنشاء اختبار محاكي',exact:true}).click();
  const mockSave=page.waitForResponse(r=>r.url().endsWith('/api/v1/assessments')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'إنشاء الاختبار المحاكي',exact:true}).click();
  const mockRes=await mockSave;expect(mockRes.status()).toBe(201);
  await expect(page).toHaveURL(/editAssessment=[0-9a-f-]+/);
  const mockID=new URL(page.url()).searchParams.get('editAssessment');
  const mockDetail=await page.request.get('/api/v1/assessments/'+mockID);
  expect(mockDetail.status()).toBe(200);expect((await mockDetail.json()).assessment.workflowStatus).toBe('draft');
  const onlyMocks=await page.request.get('/api/v1/assessments?kind=mock&pathId='+path);
  expect(onlyMocks.status()).toBe(200);expect((await onlyMocks.json()).items.every((x:{kind:string})=>x.kind==='mock')).toBe(true);
  const csrf=(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  const settings=await page.request.patch('/api/v1/taxonomy/admin/subjects/'+subject,{headers:{'X-CSRF-Token':csrf},data:{settings:{lockSkillsForNonSubscribers:true,lockLibraryForNonSubscribers:true}}});
  expect(settings.status()).toBe(200);
  const context=await browser.newContext({baseURL}); const learner=await context.newPage();
  try {
    await learner.goto('/login');
    await learner.locator('#smart-login-input').fill(env('COMMERCE_STUDENT1_EMAIL'));
    await learner.locator('#smart-login-password').fill(env('COMMERCE_PASSWORD'));
    const login=learner.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
    await learner.locator('#smart-login-submit').click();expect((await login).status()).toBe(200);
    const user=(await (await learner.request.get('/api/v1/auth/me')).json()).user;
    const scopeURL='/api/v1/learning-spaces/'+path+'/subjects/'+subject;
    const topics=await learner.request.get(scopeURL+'/foundation?page=1&limit=50');
    const topic=(await topics.json()).items.find((x:{title:string})=>x.title==='موضوع حصر 1');
    expect(topic.isLocked).toBe(true);
    const lessonURL='/api/v1/learning-spaces/foundation/'+topic.id+'/lessons/'+env('COMMERCE_FREE_LESSON_ID');
    expect((await learner.request.get(lessonURL)).status()).toBe(403);
    const files=await learner.request.get(scopeURL+'/resources/library?page=1&limit=50');
    const file=(await files.json()).items.find((x:{title:string})=>x.title==='ملف A 101');
    expect(file.isLocked).toBe(true);expect(file.externalUrl||'').toBe('');
    const download='/api/v1/learning-spaces/library/'+file.id+'/download';
    expect((await learner.request.get(download,{maxRedirects:0})).status()).toBe(403);
    const grant=await page.request.post('/api/v1/commerce/entitlements',{headers:{'X-CSRF-Token':csrf},data:{subjectType:'user',userId:user.id,schoolId:'',productId:created.id,expiresAt:null,idempotencyKey:'admin-path-audit-grant-'+user.id}});
    expect(grant.status(),await grant.text()).toBe(201);
    expect((await learner.request.get(lessonURL)).status()).toBe(200);
    const downloadAllowed=await learner.request.get(download,{maxRedirects:0});
    expect(downloadAllowed.status()).toBe(302);expect(downloadAllowed.headers().location).toBe('https://example.invalid/library');
    console.log('ACTUAL_SUBJECT_PACKAGE_ENTITLEMENT_FOUNDATION_LIBRARY');
    // The same administrator may alter future pricing, but cannot take away an
    // already-granted section. A new hidden offer can be prepared separately.
    await page.goto(pathUrl('packages'));
    const packageCard=page.getByTestId('path-package-admin-card').filter({hasText:created.name});
    await packageCard.getByRole('button',{name:'تعديل الباقة',exact:true}).click();
    const edit=page.getByRole('dialog',{name:/تعديل باقة/});
    await edit.getByLabel('السعر بالهللة').fill('1599');
    const editResponse=page.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/products/'+created.id)&&r.request().method()==='PUT');
    await edit.getByRole('button',{name:'حفظ تعديلات الباقة',exact:true}).click();
    expect((await editResponse).status()).toBe(200);
    await expect(edit).toHaveCount(0);
    await expect(packageCard).toContainText('15.99 SAR');
    expect((await learner.request.get(lessonURL)).status()).toBe(200);
    await packageCard.getByRole('button',{name:'تعديل الباقة',exact:true}).click();
    // Find the exact original subject rule, not the whole sibling or path rule.
    const exactRow=edit.getByTestId('package-scope-row').filter({has:page.locator('select').filter({has:page.locator('option:checked[value="'+subject+'"]')})});
    await expect(exactRow).toHaveCount(1);
    await exactRow.getByLabel('التأسيس',{exact:true}).uncheck();
    const deny=page.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/products/'+created.id)&&r.request().method()==='PUT');
    await edit.getByRole('button',{name:'حفظ تعديلات الباقة',exact:true}).click();
    expect((await deny).status()).toBe(409);
    await expect(edit.getByRole('alert')).toContainText('حقوق المشتركين');
    expect((await learner.request.get(lessonURL)).status()).toBe(200);
    await edit.getByRole('button',{name:'إلغاء',exact:true}).click();
    await packageCard.getByRole('button',{name:'إنشاء نسخة جديدة',exact:true}).click();
    const copy=page.getByRole('dialog',{name:/إنشاء نسخة جديدة/});
    await expect(copy.getByLabel('إظهار الباقة للبيع بعد الإنشاء')).not.toBeChecked();
    const newVersion=page.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/products')&&r.request().method()==='POST');
    await copy.getByRole('button',{name:'إنشاء باقة مخفية',exact:true}).click();
    const copied=await newVersion;expect(copied.status()).toBe(201);
    const newProduct=(await copied.json()).product;
    expect(newProduct.id).not.toBe(created.id);expect(newProduct.isVisible).toBe(false);
    expect(newProduct.package.items).toEqual(expect.arrayContaining(created.package.items));
    expect((await learner.request.get(lessonURL)).status()).toBe(200);
    console.log('ACTUAL_PACKAGE_EDIT_PROTECTED_AND_COPY_HIDDEN');
  } finally {await context.close();}
  await page.goto('/admin-dashboard/taxonomy');
  await page.getByRole('button',{name:'إضافة مسار جديد',exact:true}).click();
  await page.getByLabel('اسم المسار الجديد').fill('مسار CRUD تجريبي');
  await page.getByLabel('كود المسار الجديد').fill('PATH-CRUD-AUDIT');
  const pathCreate=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/paths')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'إنشاء المسار',exact:true}).click();
  const pr=await pathCreate;expect(pr.status()).toBe(201);const newPath=(await pr.json()).path;
  const newURL=(tab:string)=>'/admin-dashboard/taxonomy?'+new URLSearchParams({path:newPath.id,pathTab:tab});
  await page.goto(newURL('levels'));
  await page.getByRole('button',{name:'إضافة مرحلة',exact:true}).click();
  await page.getByPlaceholder('مثال: المرحلة الابتدائية - الصف الثالث').fill('مرحلة CRUD');
  await page.getByPlaceholder('مثال: ELEM_3').fill('CRUD-LEVEL');
  const lvl=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/levels')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ المرحلة',exact:true}).click();
  const levelResult=await lvl;expect(levelResult.status()).toBe(201);const newLevel=(await levelResult.json()).level;
  await page.goto(newURL('subjects'));
  await page.getByRole('button',{name:'إضافة مادة',exact:true}).click();
  await page.getByPlaceholder('مثال: القدرات الكمي').fill('مادة CRUD');
  await page.getByPlaceholder('مثال: QUANT').fill('CRUD-SUBJECT');
  await page.getByText('المرحلة الدراسية التابعة',{exact:true}).locator('xpath=..').locator('select').selectOption(newLevel.id);
  const sub=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/subjects')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ المادة',exact:true}).click();
  const subjectResult=await sub;expect(subjectResult.status()).toBe(201);const newSubject=(await subjectResult.json()).subject;
  await page.getByRole('button',{name:'تعديل المسار',exact:true}).click();
  await page.getByLabel('اسم المسار الجديد').fill('مسار CRUD معدل');
  const update=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/paths/'+newPath.id)&&r.request().method()==='PATCH');
  await page.getByRole('button',{name:'حفظ المسار',exact:true}).click();expect((await update).status()).toBe(200);
  await page.reload();
  const selected=page.getByLabel('حالة المسار حالة مسار CRUD معدل',{exact:true});
  await expect(selected).toHaveValue('active');
  await selected.selectOption('archived');
  await page.getByRole('button',{name:'تأكيد الأرشفة',exact:true}).click();
  await expect(selected).toHaveValue('archived');
  const hidden=await page.request.get('/api/v1/taxonomy/bootstrap?phase=core');
  expect((await hidden.json()).paths.some((x:{id:string})=>x.id===newPath.id)).toBe(false);
  await selected.selectOption('active');await expect(selected).toHaveValue('active');
  const restored=await page.request.get('/api/v1/taxonomy/bootstrap?phase=core');
  expect((await restored.json()).paths.some((x:{id:string})=>x.id===newPath.id)).toBe(true);
  console.log('ACTUAL_ADMIN_PATH_LEVEL_SUBJECT_CREATE_EDIT_ARCHIVE_RESTORE');
  // Actual safe-deletion journey: no cascading removal of linked data.
  const confirmDelete = async (kind:string,id:string,status:number) => {
    const deletion=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/'+kind+'/'+id)&&r.request().method()==='DELETE');
    await page.getByRole('button',{name:'تأكيد الحذف النهائي',exact:true}).click();
    expect((await deletion).status()).toBe(status);
    if(status===409) await page.getByRole('button',{name:'إلغاء',exact:true}).click();
  };
  await page.getByRole('button',{name:'حذف المسار',exact:true}).click();
  await confirmDelete('paths',newPath.id,409);
  await page.goto(newURL('levels'));
  await page.getByRole('heading',{name:'مرحلة CRUD',exact:true}).locator('xpath=../..').getByRole('button',{name:'حذف',exact:true}).click();
  await confirmDelete('levels',newLevel.id,409);
  await page.goto(newURL('subjects'));
  await page.getByRole('heading',{name:'مادة CRUD',exact:true}).locator('xpath=../..').getByRole('button',{name:'حذف',exact:true}).click();
  await confirmDelete('subjects',newSubject.id,200);
  await expect(page.getByRole('heading',{name:'مادة CRUD',exact:true})).toHaveCount(0);
  await page.goto(newURL('levels'));
  await page.getByRole('heading',{name:'مرحلة CRUD',exact:true}).locator('xpath=../..').getByRole('button',{name:'حذف',exact:true}).click();
  await confirmDelete('levels',newLevel.id,200);
  await expect(page.getByRole('heading',{name:'مرحلة CRUD',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'حذف المسار',exact:true}).click();
  await confirmDelete('paths',newPath.id,200);
  const deletedBootstrap=await page.request.get('/api/v1/taxonomy/admin/bootstrap');
  expect(deletedBootstrap.status()).toBe(200);
  const deletedData=await deletedBootstrap.json();
  expect(deletedData.paths.some((x:{id:string})=>x.id===newPath.id)).toBe(false);
  expect(deletedData.levels.some((x:{id:string})=>x.id===newLevel.id)).toBe(false);
  expect(deletedData.subjects.some((x:{id:string})=>x.id===newSubject.id)).toBe(false);
  const deleteCsrf=(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  expect((await page.request.delete('/api/v1/taxonomy/admin/subjects/'+subject,{headers:{'X-CSRF-Token':deleteCsrf}})).status()).toBe(409);
  console.log('ACTUAL_ADMIN_TAXONOMY_DEPENDENCY_SAFE_DELETE');

  for(const [email,expected] of [[env('COMMERCE_TRAINER_EMAIL'),200],[env('COMMERCE_TEACHER_EMAIL'),403]] as const) {
    const staff=await browser.newContext({baseURL});const actor=await staff.newPage();
    try {
      await actor.goto('/login');
      await actor.locator('#smart-login-input').fill(email);
      await actor.locator('#smart-login-password').fill(env('COMMERCE_PASSWORD'));
      const response=actor.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
      await actor.locator('#smart-login-submit').click();expect((await response).status()).toBe(200);
      const list=await actor.request.get('/api/v1/library?pathId='+path+'&subjectId='+subject+'&limit=50');
      expect(list.status()).toBe(expected);
      const csrf=(await (await actor.request.get('/api/v1/auth/csrf')).json()).csrfToken;
      const deny=await actor.request.patch('/api/v1/taxonomy/admin/paths/'+path,{headers:{'X-CSRF-Token':csrf},data:{name:'تغيير غير مصرح'}});
      expect(deny.status()).toBe(403);
    } finally {await staff.close();}
  }
  console.log('ACTUAL_TRAINER_SCOPE_AND_UNASSIGNED_TEACHER_DENIAL');

  console.log('ACTUAL_ADMIN_PATH_PAGINATION_PRICE_SCOPE_LIBRARY_MOCK_DRAFT');
});


test('admin path inventory exact scope: question links and skill controls', async ({page,baseURL}) => {
  test.skip(process.env.COMMERCE_LIVE!=='1'||process.env.COMMERCE_ADMIN_PATH_DATA!=='1'||!baseURL?.startsWith('http://127.0.0.1:'),'isolated loopback admin inventory fixture only');
  test.setTimeout(120_000);
  const path=env('CHECKPOINT_PATH_ID'),subject=env('CHECKPOINT_SUBJECT_ID');
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(env('COMMERCE_ADMIN_EMAIL'));
  await page.locator('#smart-login-password').fill(env('COMMERCE_PASSWORD'));
  const auth=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await auth).status()).toBe(200);
  const pathUrl=(pathTab:string,subjectTab:string)=>'/admin-dashboard/taxonomy?'+new URLSearchParams({path,pathTab,subject,subjectTab});
  const confirmDelete = async (kind:string,id:string,status:number) => {
    const deletion=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/'+kind+'/'+id)&&r.request().method()==='DELETE');
    await page.getByRole('button',{name:'تأكيد الحذف النهائي',exact:true}).click();
    expect((await deletion).status()).toBe(status);
    if(status===409) await page.getByRole('button',{name:'إلغاء',exact:true}).click();
  };
  const listQueries:URLSearchParams[]=[];
  page.on('request',r=>{const u=new URL(r.url());if(r.method()==='GET'&&u.pathname==='/api/v1/questions')listQueries.push(u.searchParams);});
  const pathFilter=page.getByLabel('مسار فلتر الأسئلة');
  const subjectFilter=page.getByLabel('مادة فلتر الأسئلة');
  await page.goto(pathUrl('subjects','questions'));
  await page.getByRole('link',{name:'إدارة بنك الأسئلة للمادة',exact:true}).click();
  await expect(pathFilter).toHaveValue(path);
  await expect(subjectFilter).toHaveValue(subject);
  await expect(page.getByText('LINK-SKILL-A',{exact:true})).toBeVisible();
  await expect(page.getByText('LINK-SKILL-B',{exact:true})).toBeVisible();
  await expect(page.getByText('LINK-OUTSIDE',{exact:true})).toHaveCount(0);
  expect(listQueries.length).toBeGreaterThan(0);
  expect(listQueries.every(q=>q.get('pathId')===path&&q.get('subjectId')===subject)).toBe(true);
  await page.goto(pathUrl('subjects','questions'));
  await page.getByText('مهارة حصر تجريبية',{exact:true}).locator('xpath=../..').getByRole('link',{name:'عرض الأسئلة',exact:true}).click();
  await expect(pathFilter).toHaveValue(path);
  await expect(subjectFilter).toHaveValue(subject);
  await expect(page.getByText('LINK-SKILL-A',{exact:true})).toBeVisible();
  await expect(page.getByText('LINK-SKILL-B',{exact:true})).toHaveCount(0);
  const linkedSkill=listQueries.at(-1)?.get('skillId')||'';
  expect(linkedSkill).toMatch(/^[0-9a-f-]{36}$/);
  expect(listQueries.every(q=>q.get('pathId')===path&&q.get('subjectId')===subject)).toBe(true);
  await page.getByRole('link',{name:'عرض جميع الأسئلة',exact:true}).click();
  await expect(pathFilter).toHaveValue('');
  await expect(subjectFilter).toHaveValue('');
  await expect(page.getByText('LINK-OUTSIDE',{exact:true})).toBeVisible();
  await page.goBack();
  await expect(pathFilter).toHaveValue(path);
  await expect(subjectFilter).toHaveValue(subject);
  await expect(page.getByText('LINK-SKILL-A',{exact:true})).toBeVisible();
  await expect(page.getByText('LINK-SKILL-B',{exact:true})).toHaveCount(0);
  const outsideResp=await page.request.get('/api/v1/questions?search=LINK-OUTSIDE');
  expect(outsideResp.status()).toBe(200);
  const outside=(await outsideResp.json()).items.find((x:{questionCode:string})=>x.questionCode==='LINK-OUTSIDE');
  expect(outside?.pathId).toBeTruthy(); expect(outside?.subjectId).toBeTruthy();
  const navigateScope=async (query:Record<string,string>)=>page.evaluate(q=>{
    const next='/admin-dashboard/questions?'+new URLSearchParams(q).toString();
    history.pushState({...history.state,idx:(history.state?.idx||0)+1},'',next);
    dispatchEvent(new PopStateEvent('popstate',{state:history.state}));
  },query);
  const startOutside=listQueries.length;
  await navigateScope({pathId:outside.pathId,subjectId:outside.subjectId});
  await expect(pathFilter).toHaveValue(outside.pathId);
  await expect(subjectFilter).toHaveValue(outside.subjectId);
  await expect(page.getByText('LINK-OUTSIDE',{exact:true})).toBeVisible();
  await expect(page.getByText('LINK-SKILL-A',{exact:true})).toHaveCount(0);
  expect(listQueries.slice(startOutside).length).toBeGreaterThan(0);
  expect(listQueries.slice(startOutside).every(q=>q.get('pathId')===outside.pathId&&q.get('subjectId')===outside.subjectId&&q.get('page')==='1'&&!q.has('skillId'))).toBe(true);
  const invalidResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/questions'&&new URL(r.url()).searchParams.get('pathId')==='invalid-scope');
  await navigateScope({pathId:'invalid-scope',subjectId:outside.subjectId});
  expect((await invalidResponse).status()).toBe(400);
  await expect(page.getByRole('cell',{name:/تعذر تحميل نتائج هذه الفلاتر/})).toBeVisible();
  await expect(page.getByText('LINK-OUTSIDE',{exact:true})).toHaveCount(0);
  await expect(page.getByText('LINK-SKILL-A',{exact:true})).toHaveCount(0);
  await navigateScope({pathId:path,subjectId:subject,skillId:linkedSkill});
  await expect(page.getByText('LINK-SKILL-A',{exact:true})).toBeVisible();
  const beforeManual=listQueries.length;
  await pathFilter.selectOption(outside.pathId);
  await expect(pathFilter).toHaveValue(outside.pathId);
  await expect(subjectFilter).toHaveValue('');
  await expect(page.getByText('LINK-OUTSIDE',{exact:true})).toBeVisible();
  expect(listQueries.slice(beforeManual).length).toBeGreaterThan(0);
  expect(listQueries.slice(beforeManual).every(q=>q.get('pathId')===outside.pathId&&!q.has('skillId'))).toBe(true);
  console.log('ACTUAL_ADMIN_PATH_QUESTION_SCOPE_LINKS');

  await page.goto(pathUrl('subjects','skills'));
  const skillStatus=page.getByLabel('حالة مهارة مهارة حصر تجريبية',{exact:true});
  const archiveResult=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/skills/'+linkedSkill)&&r.request().method()==='PATCH');
  await page.getByRole('button',{name:'أرشفة المهارة مهارة حصر تجريبية',exact:true}).click();
  await page.getByRole('button',{name:'تأكيد الأرشفة',exact:true}).click();
  expect((await archiveResult).status()).toBe(200);
  await expect(skillStatus).toHaveValue('archived');
  await skillStatus.selectOption('active');
  await expect(skillStatus).toHaveValue('active');
  await page.getByRole('button',{name:'حذف المهارة مهارة حصر تجريبية',exact:true}).click();
  await confirmDelete('skills',linkedSkill,409);
  await expect(skillStatus).toHaveValue('active');
  await page.getByRole('button',{name:'إضافة مهارة',exact:true}).click();
  await page.getByPlaceholder('مثال: SKILL-01').fill('SKILL-DISPOSABLE');
  await page.getByPlaceholder('مثال: استيعاب المقروء وحل المسائل اللفظية').fill('مهارة مؤقتة للحذف');
  const disposable=page.waitForResponse(r=>r.url().endsWith('/api/v1/taxonomy/admin/skills')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'إضافة المهارة',exact:true}).click();
  const skillCreated=await disposable;expect(skillCreated.status()).toBe(201);
  const disposableId=(await skillCreated.json()).skill.id;
  await page.getByRole('button',{name:'حذف المهارة مهارة مؤقتة للحذف',exact:true}).click();
  await confirmDelete('skills',disposableId,200);
  await expect(page.getByText('مهارة مؤقتة للحذف',{exact:true})).toHaveCount(0);
  const verifiedSkills=await (await page.request.get('/api/v1/taxonomy/admin/bootstrap')).json();
  expect(verifiedSkills.skills.find((x:{id:string})=>x.id===linkedSkill)?.status).toBe('active');
  expect(verifiedSkills.skills.some((x:{id:string})=>x.id===disposableId)).toBe(false);
  console.log('ACTUAL_ADMIN_SKILL_ARCHIVE_RESTORE_AND_SAFE_DELETE');

  const sectionCsrf=(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  const sectionHeaders={'X-CSRF-Token':sectionCsrf};
  const sectionResult=await page.request.post('/api/v1/taxonomy/admin/skill-sections',{headers:sectionHeaders,data:{subjectId:subject,name:'قسم مهارات تجريبي',sortOrder:0}});
  expect(sectionResult.status()).toBe(201);
  const sectionId=(await sectionResult.json()).section.id;
  const sectionURL='/api/v1/taxonomy/admin/skill-sections/'+sectionId;
  const assignURL='/api/v1/taxonomy/admin/skills/'+linkedSkill+'/section';
  expect((await page.request.put(assignURL,{headers:sectionHeaders,data:{sectionId}})).status()).toBe(200);
  expect((await page.request.delete(sectionURL,{headers:sectionHeaders})).status()).toBe(409);
  expect((await page.request.put(assignURL,{headers:sectionHeaders,data:{sectionId:''}})).status()).toBe(200);
  expect((await page.request.delete(sectionURL,{headers:sectionHeaders})).status()).toBe(200);
  expect((await page.request.delete(sectionURL,{headers:sectionHeaders})).status()).toBe(404);
  console.log('ACTUAL_ADMIN_SKILL_SECTION_DEPENDENCY_SAFE_DELETE');

});
