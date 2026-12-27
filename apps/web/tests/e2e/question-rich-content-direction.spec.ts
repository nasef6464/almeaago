import { expect, test } from '@playwright/test';

test.describe.configure({ timeout: 120_000 });

test('QuestionRichContent renders LTR KaTeX and RTL arabicRtlMath with RTL roots and safe blanks', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html', { waitUntil: 'domcontentloaded' });
  const ltr = page.getByTestId('ltr-math');
  await expect(ltr.locator('.katex')).toHaveCount(2);
  await expect(ltr.locator('.almeaa-rtl-math')).toHaveCount(0);
  const rtl = page.getByTestId('rtl-math');
  await expect(rtl.locator('.almeaa-rtl-math').first()).toBeVisible();
  await expect(rtl.locator('.almeaa-rtl-math').first()).toHaveAttribute('dir', 'rtl');
  await expect(rtl.locator('.almeaa-rtl-sqrt-svg').first()).toBeVisible();
  await expect(rtl.locator('.katex')).toHaveCount(0);
  await expect(rtl).not.toContainText('\\frac');

  const blank = page.getByTestId('rtl-blank');
  await expect(blank.locator('.question-blank')).toHaveText('....');
  await expect(blank.locator('.almeaa-rtl-math').first()).toBeVisible();
});

test('RTL path is XSS-safe and preserves the shared sanitizer contract', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html', { waitUntil: 'domcontentloaded' });
  const node = page.getByTestId('rtl-security');
  await expect(node.locator('strong')).toHaveText('نص');
  await expect(node.locator('script')).toHaveCount(0);
  await expect(node.locator('img[onerror], img[src^="javascript:"]')).toHaveCount(0);
  await expect(node.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(node.locator('[onerror]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { rtlAttack?: number }).rtlAttack)).toBeUndefined();
});

test('optionLabel respects Latin/Arabic/custom labels independently of mathDirection', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html', { waitUntil: 'domcontentloaded' });
  const labels = (id: string) => page.getByTestId(id + '-labels').locator('span');
  await expect(labels('ltr-latin-labels')).toHaveText(['A', 'B', 'C', 'D']);
  await expect(labels('rtl-latin-labels')).toHaveText(['A', 'B', 'C', 'D']);
  await expect(labels('ltr-arabic-labels')).toHaveText(['أ', 'ب', 'ج', 'د']);
  await expect(labels('rtl-arabic-labels')).toHaveText(['أ', 'ب', 'ج', 'د']);
  await expect(labels('ltr-custom-labels')).toHaveText(['1', '2', '3', '4']);
});

test('rtlMath.css is loaded lazily only when an RTL question is rendered', async ({ page }) => {
  const rtlCssRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('rtlMath.css')) rtlCssRequests.push(request.url());
  });
  await page.goto('/tests/e2e/fixtures/question-rich-content.html?only=ltr', { waitUntil: 'networkidle' });
  await expect(page.getByTestId('ltr-math').locator('.katex').first()).toBeVisible();
  expect(rtlCssRequests).toHaveLength(0);
  await page.goto('/tests/e2e/fixtures/question-rich-content.html?only=rtl', { waitUntil: 'networkidle' });
  await expect(page.getByTestId('rtl-math').locator('.almeaa-rtl-math').first()).toBeVisible();
  await expect.poll(() => rtlCssRequests.length).toBeGreaterThan(0);
  expect(await page.getByTestId('rtl-math').locator('.almeaa-rtl-math').first().evaluate(
    (node) => getComputedStyle(node).display,
  )).not.toBe('inline');
});


test('RTL LaTeX XSS payload stays inert inside appendRtlMath output', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html', { waitUntil: 'domcontentloaded' });
  const node = page.getByTestId('rtl-latex-xss');
  await expect(node.locator('.almeaa-rtl-math').first()).toBeVisible();
  await expect(node.locator('img, script, [onerror], a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { rtlAttack?: number }).rtlAttack)).toBeUndefined();
});

test('RTL tables render structured math inside the responsive content boundary', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html', { waitUntil: 'domcontentloaded' });
  const node = page.getByTestId('rtl-table');
  await expect(node.locator('table')).toBeVisible();
  await expect(node.locator('th')).toHaveText(['المادة', 'Value']);
  await expect(node.locator('td')).toHaveCount(4);
  await expect(node.locator('.almeaa-rtl-math').first()).toBeVisible();
  expect(await node.locator('table').evaluate((table) => getComputedStyle(table.closest('.question-rich-content')!).overflowX)).toBe('auto');
});

test('mixed Arabic/English direction markers survive sanitization inside RTL content', async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html', { waitUntil: 'domcontentloaded' });
  const node = page.getByTestId('rtl-mixed-language');
  await expect(node.locator('p[dir="rtl"][lang="ar"]')).toContainText('اقرأ ثم أجب');
  await expect(node.locator('p[dir="ltr"][lang="en"]')).toContainText('Solve');
  await expect(node.locator('span[dir="ltr"][lang="en"]')).toContainText('Answer in English');
  await expect(node.locator('.almeaa-rtl-math').first()).toBeVisible();
});
