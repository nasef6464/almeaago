import { expect, test } from '@playwright/test';

const learner = { id: 'learner-1', name: 'طالب تجريبي', role: 'student', roles: ['student'], status: 'active' };
const attempt = {
  id: 'mobile-tutor-attempt', assessmentId: 'mobile-tutor-assessment', assessmentVersion: 1,
  attemptNumber: 1, status: 'in_progress', title: 'اختبار موضع المساعد', kind: 'normal',
  totalQuestions: 1, questions: [{
    id: 'mobile-tutor-question', version: 1, type: 'mcq', text: 'سؤال تجريبي بخيارات متعددة',
    options: ['خيار أول', 'خيار ثانٍ', 'خيار ثالث', 'خيار رابع'].map((text, index) => ({ index, text })),
  }], answers: [],
};

test('the tutor no longer floats over narrow active attempts but still floats on desktop and other pages', async ({ page }, testInfo) => {
  let tutorRequests = 0;
  await page.route(url => url.protocol.startsWith('http') && !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort());
  await page.route('**/api/v1/ai/**', route => {
    tutorRequests++;
    return route.abort();
  });
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: learner } }));
  await page.route(`**/api/v1/assessment-attempts/${attempt.id}`, route => route.fulfill({ json: { attempt } }));
  await page.goto(`/assessment-attempts/${attempt.id}`);
  const launcher = page.getByRole('button', { name: 'المساعد الذكي الصوتي', exact: true });
  const shell = launcher.locator('..');
  const submit = page.getByRole('button', { name: 'تسليم الاختبار', exact: true });
  await expect(submit).toBeVisible();

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 600 });
    await expect(shell).toHaveCSS('position', 'relative');
    const submitBox = (await submit.boundingBox())!;
    const launcherBox = (await launcher.boundingBox())!;
    expect(launcherBox.y).toBeGreaterThanOrEqual(submitBox.y + submitBox.height);
    for (const text of ['خيار أول', 'خيار ثانٍ', 'خيار ثالث', 'خيار رابع']) {
      await page.getByRole('button', { name: new RegExp(text) }).click({ trial: true });
    }
  }
  await launcher.click();
  const dialog = page.getByRole('dialog', { name: 'معلم المئة الذكي' });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.parentElement!.getBoundingClientRect().top)).toBeGreaterThanOrEqual((await submit.boundingBox())!.y);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: testInfo.outputPath('tutor-mobile-open.png'), fullPage: true });
  await dialog.getByRole('button', { name: 'إغلاق', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(launcher).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: testInfo.outputPath('tutor-mobile-closed.png'), fullPage: true });

  await page.setViewportSize({ width: 820, height: 900 });
  await expect(shell).toHaveCSS('position', 'fixed');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'فتح المساعد الذكي' }).locator('..')).toHaveCSS('position', 'fixed');
  expect(tutorRequests).toBe(0);
});

for (const width of [320, 390]) {
  for (const finished of [false, true]) {
    test(`${width}px ${finished ? 'post-sections submission' : 'active questions'} keeps learner controls and layering usable`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 600 });
      await page.route(url => url.protocol.startsWith('http') && !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort());
      await page.route('**/api/v1/ai/**', route => route.abort());
      await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: learner } }));
      await page.route('**/api/v1/content/public-contact-widget', route => route.fulfill({ json: {
        enabled: true, channel: 'whatsapp', whatsappNumber: '+15550100001', whatsappMessage: '',
        openInNewTab: true, showOnPublicPages: true, showOnDashboardPages: true,
      } }));
      await page.route(`**/api/v1/assessment-attempts/${attempt.id}`, route => route.fulfill({ json: {
        attempt: finished ? { ...attempt, kind: 'mock', questions: [], sectionProgress: {
          currentSectionId: '', startedAt: '2026-01-01T00:00:00Z', deadline: null,
          finished: true, serverTime: '2026-01-01T00:00:00Z',
        } } : attempt,
      } }));
      if (finished) {
        // The finished state auto-submits. Keep the genuine retry screen open
        // by returning a failed submit, without creating a real attempt.
        await page.route(`**/api/v1/assessment-attempts/${attempt.id}/submit`, route => route.fulfill({
          status: 409, json: { message: 'Synthetic submit retry' },
        }));
      }
      await page.goto(`/assessment-attempts/${attempt.id}`);

      if (finished) await expect(page.getByText('انتهت أقسام الاختبار.', { exact: true })).toBeVisible();
      const submit = page.getByRole('button', { name: 'تسليم الاختبار', exact: true });
      const launcher = page.getByRole('button', { name: 'المساعد الذكي الصوتي', exact: true });
      const contact = page.getByRole('link', { name: 'تواصل معنا عبر واتساب', exact: true });
      await expect(contact).toBeVisible();
      await expect(launcher.locator('..')).toHaveCSS('position', 'relative');
      expect((await launcher.boundingBox())!.y).toBeGreaterThanOrEqual((await submit.boundingBox())!.y + (await submit.boundingBox())!.height);
      await launcher.click();
      const tutor = page.getByRole('dialog', { name: 'معلم المئة الذكي' });
      await expect(tutor).toBeVisible();
      expect((await tutor.boundingBox())!.y).toBeGreaterThanOrEqual((await submit.boundingBox())!.y + (await submit.boundingBox())!.height);
      await submit.click({ trial: true });
      const scrollToTutor = () => tutor.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await scrollToTutor();
      const contactBox = (await contact.boundingBox())!;
      const point = { x: contactBox.x + contactBox.width / 2, y: contactBox.y + contactBox.height / 2 };
      expect(await tutor.evaluate((el, { x, y }) => {
        const bounds = el.getBoundingClientRect();
        return {
          overlapping: x > bounds.left && x < bounds.right && y > bounds.top && y < bounds.bottom,
          receivesInput: el.contains(document.elementFromPoint(x, y)),
        };
      }, point)).toEqual({ overlapping: true, receivesInput: true });
      await page.screenshot({ path: testInfo.outputPath(`tutor-${width}-${finished ? 'post-sections' : 'questions'}.png`) });

      if (!finished) {
        await page.getByRole('button', { name: 'إنهاء الاختبار', exact: true }).click();
        const confirm = page.getByRole('button', { name: 'نعم، قم بالتسليم' });
        await expect(confirm).toBeVisible();
        await scrollToTutor();
        await expect(tutor).toBeVisible();
        expect(await confirm.evaluate((button, { x, y }) => {
          const overlay = button.closest('.fixed.inset-0');
          return overlay?.contains(document.elementFromPoint(x, y));
        }, point)).toBe(true);
        await confirm.click({ trial: true });
        await page.screenshot({ path: testInfo.outputPath(`tutor-${width}-submit-confirm.png`) });
      }
    });
  }
}
