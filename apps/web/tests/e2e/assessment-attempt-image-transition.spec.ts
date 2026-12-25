import { expect, test, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import type { Attempt, AttemptQuestion } from '../../src/features/assessment/api/attempt-client';

const figures = [
  { url: '/attempt-image-first.svg', alt: 'الرسم الأول', color: [255, 0, 170] },
  { url: '/attempt-image-second.svg', alt: 'الرسم الثاني', color: [0, 221, 0] },
  { url: '/attempt-image-third.svg', alt: 'الرسم الثالث', color: [0, 128, 255] },
];

function figureSvg({ color }: (typeof figures)[number]) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="250" height="120"><rect width="250" height="120" fill="rgb(${color.join(',')})"/></svg>`;
}

async function countFigurePixels(page: Page, color: number[], screenshotPath?: string) {
  const { data } = PNG.sync.read(await page.screenshot({ path: screenshotPath }));
  let matches = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === color[0] && data[i + 1] === color[1] && data[i + 2] === color[2]) matches++;
  }
  return matches;
}

for (const width of [390, 820, 1440]) {
  test(`attempt never paints the previous figure while the next one loads at ${width}px RTL`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const questions: AttemptQuestion[] = figures.map((figure, index) => ({
      id: `question-${index + 1}`, version: index === 0 ? 1 : 2, sectionId: '', sortOrder: index, points: 1,
      type: 'mcq', text: `نص سؤال ${index + 1}`, imageAssetId: '', imageUrl: figure.url, imageAlt: figure.alt,
      optionsEmbeddedInImage: index === 0, videoUrl: '', difficulty: '',
      learnerPresentation: { optionLabelStyle: 'latin', showOptionText: true, showOptionLabels: true },
      options: [{ index: 0, text: `خيار من سؤال ${index + 1}`, assetId: '' }, { index: 1, text: 'خيار آخر', assetId: '' }],
    }));
    const attempt: Attempt = {
      id: 'image-transition-attempt', assessmentId: 'image-transition-assessment', assessmentVersion: 1,
      attemptNumber: 1, status: 'in_progress', title: 'تدريب الفيزياء', startedAt: new Date().toISOString(),
      expiresAt: null, submittedAt: null, showProgressBar: true, requireAnswerBeforeNext: false,
      allowQuestionReview: true, randomizeOptions: false, questions, answers: [],
    };
    await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: {
      id: 'image-transition-student', name: 'طالب', email: 'student@example.invalid',
      role: 'student', roles: ['student'], status: 'active',
    } } }));
    await page.route('**/api/v1/auth/csrf', route => route.fulfill({ json: { csrfToken: 'test-csrf' } }));
    await page.route(`**/api/v1/assessment-attempts/${attempt.id}`, route => route.fulfill({ json: { attempt } }));
    await page.route(`**/api/v1/assessment-attempts/${attempt.id}/questions/*/time`, route => route.fulfill({ json: { timeSpentSeconds: 1 } }));

    await page.route(`**${figures[0].url}`, route => route.fulfill({ contentType: 'image/svg+xml', body: figureSvg(figures[0]) }));
    const pending = figures.slice(1).map(figure => ({
      figure,
      requested: Promise.withResolvers<void>(),
      respond: Promise.withResolvers<void>(),
    }));
    for (const { figure, requested, respond } of pending) {
      await page.route(`**${figure.url}`, async route => {
        requested.resolve();
        await respond.promise;
        await route.fulfill({ contentType: 'image/svg+xml', body: figureSvg(figure) });
      });
    }

    try {
      await page.goto(`/assessment-attempts/${attempt.id}`, { waitUntil: 'domcontentloaded' });
      await expect.poll(() => countFigurePixels(page, figures[0].color)).toBeGreaterThan(1000);
      for (const [index, { figure, requested, respond }] of pending.entries()) {
        const position = index + 2;
        await page.getByRole('button', { name: 'التالي', exact: true }).click();
        await expect(page.getByRole('heading', { name: `نص سؤال ${position}`, exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: new RegExp(`خيار من سؤال ${position}`) })).toBeVisible();
        await requested.promise;
        expect.soft(await countFigurePixels(page, figures[index].color, testInfo.outputPath(`question-${position}-pending.png`))).toBe(0);
        respond.resolve();
        await expect(page.getByRole('img', { name: figure.alt })).toBeVisible();
        await expect.poll(() => countFigurePixels(page, figure.color)).toBeGreaterThan(1000);
        await page.screenshot({ path: testInfo.outputPath(`question-${position}-ready.png`) });
      }
    } finally {
      for (const { respond } of pending) respond.resolve();
    }
  });
}
