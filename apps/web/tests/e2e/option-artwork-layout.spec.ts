import { expect, test, type Page } from '@playwright/test';

const svg = (label: string) =>
  'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140"><rect width="200" height="140" fill="#eef2ff"/><circle cx="100" cy="70" r="45" fill="none" stroke="#3730a3" stroke-width="4"/><text x="100" y="76" text-anchor="middle" font-size="20">${label}</text></svg>`);

const artworkQuestion = {
  id: 'art1', version: 1, sectionId: '', sortOrder: 0, points: 1, type: 'mcq',
  text: 'أي الرسوم يمثل الدائرة؟', passage: '', imageAssetId: '', imageUrl: svg('stem'),
  imageAlt: 'رسمة رأس السؤال', optionsEmbeddedInImage: false,
  learnerPresentation: { optionLabelStyle: 'latin', showOptionText: true, showOptionLabels: true, mathDirection: 'ltr' },
  options: ['A', 'B', 'C', 'D'].map((text, index) => ({ index, text, assetId: '', imageUrl: svg(text) })),
};

const table = (p: string[]) =>
  `<table><tr><th>X</th><td>0</td><td>1</td><td>2</td></tr><tr><th>P(X)</th>${p.map(v => `<td>${v}</td>`).join('')}</tr></table>`;
const tableQuestion = {
  ...artworkQuestion, id: 'tbl1', imageUrl: '',
  text: 'رميت قطعتي نقد متمايزتين مرة واحدة، فأي الجداول يمثل التوزيع الاحتمالي؟',
  options: [
    ['1/4', '1/2', '1/4'], ['1/2', '1/4', '1/4'], ['1/4', '1/4', '1/2'], ['1/3', '1/3', '1/3'],
  ].map((p, index) => ({ index, text: table(p), assetId: '' })),
};

async function open(page: Page, questions: unknown[]) {
  await page.route('**/api/v1/public-assessments/layout/start', r =>
    r.fulfill({ json: { attempt: { id: 'pub-1', title: 'اختبار', attemptNumber: 1, status: 'in_progress', questions, optionLayout: 'auto' } }, status: 201 }));
  await page.goto('/barcode-test/layout', { waitUntil: 'domcontentloaded' });
}

for (const width of [390, 820, 1440]) {
  test(`artwork choices arrange automatically with no duplicate label at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, [artworkQuestion]);
    const grid = page.locator('.automatic-choice-grid');
    await expect(grid).toBeVisible();
    // Automatic arrangement: 2x2 on phone, four in one row when they fit.
    const expectedColumns = width === 390 ? '2' : '4';
    await expect.poll(() => grid.evaluate(el => getComputedStyle(el).getPropertyValue('--automatic-choice-columns').trim())).toBe(expectedColumns);
    const tiles = grid.locator(':scope > div');
    await expect(tiles).toHaveCount(4);
    const boxes = await tiles.evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y) }; }));
    expect(boxes[0].y).toBe(boxes[1].y);
    if (expectedColumns === '2') {
      expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
      expect(boxes[2].y).toBe(boxes[3].y);
    } else {
      expect(boxes[2].y).toBe(boxes[0].y);
      expect(boxes[3].y).toBe(boxes[0].y);
    }
    // Label chip only: the stored "A" option text must not render a second time.
    await expect(grid.getByText('A', { exact: true })).toHaveCount(1);
    // Stem figure beside text when wide, below it when narrow, never cropped.
    const layout = page.locator('.learner-stem-layout');
    const stem = await layout.evaluate(el => {
      const text = el.querySelector('.learner-stem-text')!.getBoundingClientRect();
      const figure = el.querySelector('.learner-stem-figure')!.getBoundingClientRect();
      const img = el.querySelector('img')!;
      return { text, figure, fit: getComputedStyle(img).objectFit, imgWidth: img.getBoundingClientRect().width };
    });
    expect(stem.fit).toBe('contain');
    expect(stem.imgWidth).toBeGreaterThan(150);
    if (width >= 768) expect(Math.abs(stem.figure.y - stem.text.y)).toBeLessThan(40);
    else expect(stem.figure.y).toBeGreaterThan(stem.text.y);
  });
}

test('text-table choices stay 2x2 and readable on phone (P146-Q65 shape)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page, [tableQuestion]);
  const grid = page.locator('.automatic-choice-grid');
  await expect(grid.locator('table')).toHaveCount(4);
  await expect.poll(() => grid.evaluate(el => getComputedStyle(el).getPropertyValue('--automatic-choice-columns').trim())).toBe('2');
  const cell = grid.locator('td').first();
  const fontSize = await cell.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(12);
  await expect(grid.locator('table .katex').first()).toBeVisible();
  const overflow = await grid.evaluate(el => Array.from(el.querySelectorAll('table')).some(t => t.getBoundingClientRect().width > t.closest('.automatic-choice-grid > div')!.getBoundingClientRect().width + 1));
  expect(overflow).toBe(false);
});
