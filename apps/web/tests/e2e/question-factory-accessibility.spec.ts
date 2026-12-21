import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const LIVE = process.env.QF7_LIVE === '1';
const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is required when QF7_LIVE=1');
  return value;
};

async function loginFromUi(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 30000 });
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(password);
  const login = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 30000 });
}

test.describe('QF-8 live accessibility audit', () => {
  test.skip(!LIVE, 'requires isolated Go API + PostgreSQL + Redis and QF7_LIVE=1');

  test('admin bank/factory screens have no serious/critical axe violations at 390/820/1440 and usable tab order', async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(20_000);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginFromUi(page, required('QF7_ADMIN_EMAIL'), required('QF7_PASSWORD'));
    await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible({ timeout: 30000 });
    const bankTab = page.getByRole('tab', { name: 'بنك الأسئلة' });
    const factoryTab = page.getByRole('tab', { name: 'مصنع الأسئلة' });
    const operations = page.getByRole('group', { name: 'عمليات مصنع الأسئلة' });
    const scans: Array<{ width: number; screen: string; violations: Array<{ id: string; impact?: string | null; nodes: Array<{ target: string[]; html: string; summary: string }> }> }> = [];
    const scan = async (width: number, screen: string) => {
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      scans.push({ width, screen, violations: result.violations.map((violation) => ({ id: violation.id, impact: violation.impact, nodes: violation.nodes.map((node) => ({ target: node.target.map(String), html: node.html.slice(0, 240), summary: node.failureSummary || '' })) })) });
    };

    for (const [width, height] of [[390, 844], [820, 1180], [1440, 1000]] as const) {
      await page.setViewportSize({ width, height });
      await bankTab.click();
      await expect(page.getByLabel('بحث بنك الأسئلة')).toBeVisible();
      await expect(page.locator('tbody input[type="checkbox"]').first()).toBeVisible({ timeout: 30000 });
      await scan(width, 'bank');
      await factoryTab.click();
      await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible();
      await expect(page.getByRole('navigation', { name: 'أقسام محرر السؤال' }).getByRole('link')).toHaveCount(7);
      await scan(width, 'factory-create');
      const figureSummary = page.getByTestId('question-figure-library').locator('summary').first();
      await figureSummary.click();
      await expect(page.getByRole('button', { name: /^إدراج رسم / })).toHaveCount(7);
      await scan(width, 'factory-figure-library');
      const triangleCard = page.locator('article').filter({ hasText: 'مثلث قائم' }).first();
      const trianglePreview = page.getByAltText('رسم مثلث قائم');
      const originalPreview = await trianglePreview.getAttribute('src');
      await triangleCard.getByText('تعديل قيم القالب').click();
      await page.getByLabel('تعديل مثلث قائم: الضلع أ').fill('8 سم');
      expect(await trianglePreview.getAttribute('src')).not.toBe(originalPreview);
      await scan(width, 'factory-figure-library-editor');
      await triangleCard.getByRole('button', { name: 'استعادة القيم الأصلية' }).click();
      expect(await trianglePreview.getAttribute('src')).toBe(originalPreview);
      await triangleCard.getByText('تعديل قيم القالب').click();
      await figureSummary.click();
      await operations.getByRole('button', { name: 'الاستيراد الجماعي' }).click();
      await expect(page.getByRole('region', { name: 'استيراد الأسئلة' })).toBeVisible();
      await scan(width, 'factory-import');
      await operations.getByRole('button', { name: 'تصدير الحزمة' }).click();
      await expect(page.getByRole('region', { name: 'تصدير حزمة المصنع' })).toBeVisible();
      await scan(width, 'factory-export');
      await operations.getByRole('button', { name: 'تحديث الأسئلة' }).click();
      await expect(page.getByRole('region', { name: 'تحديث أسئلة موجودة بملف مكتوب' })).toBeVisible();
      await scan(width, 'factory-update');
      await operations.getByRole('button', { name: 'إنشاء سؤال' }).click();
      await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible();
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('heading', { name: 'مركز بنك الأسئلة' }).click();
    const keyboardStops: Array<{ tag: string; name: string }> = [];
    for (let index = 0; index < 12; index += 1) {
      await page.keyboard.press('Tab');
      keyboardStops.push(await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        if (!active || active === document.body) return { tag: 'BODY', name: '' };
        const label = active.getAttribute('aria-label') || active.getAttribute('placeholder') || active.innerText || active.getAttribute('title') || '';
        return { tag: active.tagName, name: label.replace(/\s+/g, ' ').trim().slice(0, 100) };
      }));
    }
    const serious = scans.flatMap((item) => item.violations.filter((violation) => violation.impact === 'serious' || violation.impact === 'critical').map((violation) => ({ width: item.width, screen: item.screen, id: violation.id, nodes: violation.nodes })));
    const allViolations = scans.map((item) => ({ width: item.width, screen: item.screen, violations: item.violations }));
    const summary = { viewports: [390, 820, 1440], scanned: scans.length, violationCounts: scans.map((item) => ({ width: item.width, screen: item.screen, count: item.violations.length, ids: item.violations.map((violation) => violation.id) })), seriousOrCritical: serious, keyboardStops, unnamedKeyboardStops: keyboardStops.filter((stop) => stop.tag !== 'BODY' && !stop.name), allViolations };
    await writeFile(testInfo.outputPath('qf8-accessibility-result.json'), JSON.stringify(summary, null, 2));
    console.log('AXE_SCAN_SUMMARY ' + JSON.stringify({ scanned: summary.scanned, totalViolations: summary.violationCounts.reduce((sum, item) => sum + item.count, 0), seriousOrCritical: serious.length }));
    console.log('AXE_SERIOUS_DETAILS ' + JSON.stringify(serious).slice(0, 12000));
    expect(serious).toEqual([]);
    expect(summary.unnamedKeyboardStops).toEqual([]);
  });
});
