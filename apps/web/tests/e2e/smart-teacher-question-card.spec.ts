import {expect,test} from '@playwright/test';

for (const width of [390,820,1440]) {
  test(`pure post-result card keeps canonically indexed rich question content at ${width}px`,async({page})=>{
    const apiRequests:string[]=[];
    await page.route('**/api/v1/**',route=>{apiRequests.push(route.request().url());return route.abort()});
    await page.setViewportSize({width,height:900});
    await page.goto('/tests/e2e/fixtures/smart-teacher-card.html');
    const separate=page.getByTestId('separate');
    await expect(separate.getByText('قطعة مستقلة')).toBeVisible();
    await expect(separate.locator('.learner-stem-text .question-rich-content')).toHaveAttribute('data-math-direction','rtl');
    await expect(separate.getByRole('img',{name:'رسم السؤال'})).toBeVisible();
    await expect(separate.getByRole('img',{name:'صورة الخيار جيم'})).toBeVisible();
    await expect(separate.locator('[data-answer-index="2"]')).toContainText('الإجابة الصحيحة');
    await expect(separate.locator('[data-answer-index="2"]')).toContainText('جيم');
    await expect(separate.locator('[data-answer-index="0"]')).toContainText('اختيارك');
    await expect(separate.locator('[data-answer-index="0"]')).toContainText('ألف');
    const combined=page.getByTestId('combined');
    await expect(combined.getByRole('img',{name:'رسم السؤال'})).toBeVisible();
    await expect(combined.getByText('DUPLICATE-STEM')).toHaveCount(0);
    await expect(combined.getByText('الخيار صفر')).toHaveCount(0);
    await expect(combined.locator('[data-answer-index="2"]')).toContainText('جيم');
    await expect(page.getByTestId('ungraded').getByText('الإجابة الصحيحة')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
    expect(apiRequests).toEqual([]);
  });
}
