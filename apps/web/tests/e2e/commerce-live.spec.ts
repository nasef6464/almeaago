import { expect, test } from '@playwright/test';

const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required when COMMERCE_LIVE=1`);
  return value;
};

test.describe('COM-01 Live Go/PostgreSQL Commerce Browser Journey (zero mocks)', () => {
  test.skip(process.env.COMMERCE_LIVE !== '1', 'isolated Go and PostgreSQL live fixture required');

  test('pricing membership -> discount -> checkout -> admin review -> course unlock/isolation -> refund revoke -> voucher redeem', async ({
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

      // 2. Student 1 visits /pricing -> clicks annual golden_excellence -> navigates to real /checkout?productId=...
      const membershipsRes = page.waitForResponse(
        (r) => r.url().includes('/api/v1/commerce/catalog/memberships') && r.request().method() === 'GET',
      );
      await page.goto('/pricing', { waitUntil: 'domcontentloaded' });
      expect((await membershipsRes).status()).toBe(200);
      const excellenceHeading = page.getByRole('heading', { name: /باقة التميز والمحاكيات/ });
      await expect(excellenceHeading).toBeVisible({ timeout: 30_000 });
      const excellenceCard = page.locator('div.rounded-3xl').filter({ has: excellenceHeading }).first();
      await expect(excellenceCard).toContainText(/379|٣٧٩/);
      await excellenceCard.getByRole('button', { name: 'اشترك الآن في الباقة' }).click();

      await expect(page).toHaveURL(new RegExp(`/checkout\\?productId=${membershipProductId}$`));
      await expect(page.getByRole('heading', { name: /طلب شراء/ })).toBeVisible();
      expect(page.url()).not.toContain('tier-');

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
      const summaryRes = await page.request.get('/api/v1/commerce/access/summary');
      expect(summaryRes.status()).toBe(200);
      expect((await summaryRes.json()).summary.activeTierId).toBe('golden_excellence');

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
      const refundAnswers = ['re_live_7788', 'tap dashboard refund live 7788'];
      const dialogHandler = (d: any) => void d.accept(refundAnswers.shift() || '');
      adminPage.on('dialog', dialogHandler);
      const refundRes = adminPage.waitForResponse(
        (r) => r.url().includes('/api/v1/commerce/admin/payment-requests/') && r.url().endsWith('/reversal'),
      );
      await paidRow.getByRole('button', { name: 'تسجيل استرداد كامل' }).click();
      expect((await refundRes).status()).toBe(200);
      adminPage.off('dialog', dialogHandler);
      await expect(adminPage.getByText('تم تسجيل الاسترداد الكامل وإلغاء الوصول المرتبط بالدفع.')).toBeVisible();

      await adminPage.reload({ waitUntil: 'domcontentloaded' });
      await expect(settledSection.getByRole('article').filter({ hasText: 'LIVE-REF-2026' }).first()).toContainText(
        'تم عكس البيع: refunded',
      );

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('course-commerce-lock')).toBeVisible();
      const revokedSummary = await page.request.get('/api/v1/commerce/access/summary');
      expect((await revokedSummary.json()).summary.activeTierId).toBe('free_starter');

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
      await page.getByPlaceholder('أدخل رمز التفعيل هنا...').fill('ACCESS-LIVE-2026');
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
      await player.getByRole('menuitem', { name: /Speed/ }).click();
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
