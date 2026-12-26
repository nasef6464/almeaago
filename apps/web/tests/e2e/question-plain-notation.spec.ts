import { expect, test, type Page } from '@playwright/test';

async function openFixture(page: Page) {
  await page.goto('/tests/e2e/fixtures/question-rich-content.html?only=plain', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('arabic-fraction')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const [width, height] of [[390, 844], [820, 1180], [1280, 900], [1440, 900]]) {
  test.describe(`${width}px RTL`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(async ({ page }) => openFixture(page));

    test('Arabic-Indic fraction stacks the whole numerator above the denominator', async ({ page }) => {
      const question = page.getByTestId('arabic-fraction');
      await expect(question.locator('.almeaa-rtl-frac')).toHaveCount(1);
      const top = question.locator('.almeaa-rtl-frac-num');
      const bottom = question.locator('.almeaa-rtl-frac-den');
      await expect(top).toHaveText('٥');
      await expect(bottom).toHaveText('٣');
      await expect(question.locator('.katex')).toHaveCount(0);
      await expect.poll(async () => {
        const num = (await top.boundingBox())!;
        const den = (await bottom.boundingBox())!;
        return num.y + num.height <= den.y + 1 && Math.abs(num.x + num.width / 2 - den.x - den.width / 2) < 1;
      }).toBe(true);
    });

    test('ambiguous mixed-digit fraction stays literal and is never partially rendered', async ({ page }) => {
      const question = page.getByTestId('mixed-digit-fraction');
      await expect(question).toHaveText('أوجد قيمة ٥2/3 في المثال.');
      await expect(question.locator('.almeaa-rtl-math, .katex')).toHaveCount(0);
    });

    test('bare radical has an overbar and its hook on the right', async ({ page }) => {
      const question = page.getByTestId('arabic-radical');
      const radical = question.locator('.almeaa-rtl-sqrt');
      const body = radical.locator('.almeaa-rtl-sqrt-body');
      await expect(radical.locator('svg')).toBeVisible();
      await expect(body).toHaveText('س');
      await expect.poll(() => radical.evaluate((root) => {
        const sign = root.querySelector('.almeaa-rtl-sqrt-sign')!.getBoundingClientRect();
        const radicand = root.querySelector('.almeaa-rtl-sqrt-body')!;
        return sign.left >= radicand.getBoundingClientRect().right - 1 && parseFloat(getComputedStyle(radicand).borderTopWidth) > 0;
      })).toBe(true);
    });

    test('the complete Latin sequence is isolated and reads left to right in either math mode', async ({ page }) => {
      for (const id of ['latin-sequence', 'latin-sequence-rtl-math']) {
        const question = page.getByTestId(id);
        const isolate = question.locator('bdi[dir="ltr"]');
        await expect(isolate).toHaveText(/^A\s*→\s*C\s*→\s*E\s*→\s*G$/);
        const positions = await isolate.evaluate((node) => {
          const text = node.firstChild!;
          const letters = Array.from(text.textContent!.matchAll(/[ACEG]/g));
          return letters.map(({ index }) => {
            const range = document.createRange();
            range.setStart(text, index);
            range.setEnd(text, index + 1);
            return range.getBoundingClientRect().left;
          });
        });
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  });
}
