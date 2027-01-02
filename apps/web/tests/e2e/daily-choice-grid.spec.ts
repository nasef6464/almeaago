import { expect, test } from '@playwright/test';

for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
  test(`daily drill component retains answer layout and completed state at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.route("**/api/v1/auth/me", route => route.fulfill({ status: 401, json: { error: "fixture session not required" } }));
    await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { csrfToken: "fixture-csrf" } }));
    // speedDrillClient.today/grade are server-owned; mock them at the transport
    // boundary beside auth/me. The grade result becomes today's persisted
    // attempt, so a reload must show the completed state, not a fresh drill.
    const questions = Array.from({ length: 5 }, (_, i) => ({
      id: `fixture-q${i + 1}`,
      question: `ما ناتج ${i + 2} + ${i + 3}؟`,
      category: 'كمي',
      skill: 'حساب',
      options: ['12', '24', '36', '48'],
      targetSeconds: 60,
    }));
    let attempt: unknown = null;
    await page.route("**/api/v1/review/speed-drill**", route => {
      if (new URL(route.request().url()).pathname.endsWith('/grade')) {
        const answers = (route.request().postDataJSON() as { answers: number[] }).answers;
        const items = questions.map((q, i) => ({
          questionId: q.id,
          selectedOptionIndex: answers[i] ?? -1,
          correct: answers[i] === 0,
          correctOptionIndex: 0,
          speedTrick: 'حيلة fixture',
        }));
        const result = {
          dateKey: '2027-01-02',
          score: items.filter(item => item.correct).length,
          totalQuestions: questions.length,
          items,
          recorded: true,
        };
        attempt = result;
        return route.fulfill({ json: { result } });
      }
      return route.fulfill({ json: { dateKey: '2027-01-02', questions, attempt } });
    });
    await page.goto('/tests/e2e/fixtures/daily-choice-grid.html');
    await page.getByTestId('start-daily-drill-btn').click();
    const grid = page.getByRole('group', { name: 'الاختيارات' });
    const buttons = grid.getByRole('button');
    await expect(buttons).toHaveCount(4);
    await expect.poll(() => buttons.evaluateAll(els => {
      const boxes = els.map(el => el.getBoundingClientRect());
      return boxes.every(box => Math.abs(box.width - boxes[0]!.width) < 1 && Math.abs(box.height - boxes[0]!.height) < 1);
    })).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await grid.locator('..').screenshot({ path: testInfo.outputPath(`daily-drill-${width}.png`), animations: 'disabled' });
    for (let i = 0; i < 5; i++) {
      await expect(page.getByText(`السؤال ${i + 1} من 5`, { exact: true })).toBeVisible();
      await page.getByTestId('drill-opt-0').click();
    }
    await expect(page.getByRole('button', { name: 'العودة للوحة التحكم' })).toBeVisible();
    await page.reload();
    await page.getByTestId('start-daily-drill-btn').click();
    await expect(page.getByRole('button', { name: 'العودة للوحة التحكم' })).toBeVisible();
    await expect(grid).toHaveCount(0);
  });
}
