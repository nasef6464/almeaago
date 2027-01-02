import {expect,test} from '@playwright/test';
test('speed drill and completion use the canonical mathematical renderer and original answer indices',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/auth/me', route => route.fulfill({status:401,json:{error:'fixture session not required'}}));
 await page.route('**/api/v1/auth/csrf', route => route.fulfill({json:{csrfToken:'csrf-drill'}}));
 let gradeBody:unknown=null;
 await page.route('**/api/v1/review/speed-drill/grade', route => {
  gradeBody=route.request().postDataJSON();
  return route.fulfill({json:{result:{dateKey:'2027-01-02',score:2,totalQuestions:2,recorded:true,items:[
   {questionId:'s1',selectedOptionIndex:1,correct:true,correctOptionIndex:1,speedTrick:'الشرح $\\frac{1}{2}$'},
   {questionId:'s2',selectedOptionIndex:1,correct:true,correctOptionIndex:1,speedTrick:'Use $\\sqrt{x}$'},
  ]}}});
 });
 await page.goto('/tests/e2e/fixtures/daily-drill-math.html');
 await expect(page.locator('.almeaa-rtl-frac')).toBeVisible();
 const grid=page.getByRole('group',{name:'الاختيارات'});
 await expect(grid).toHaveAttribute('data-choice-direction','rtl');
 await expect(page.getByTestId('drill-opt-1')).toContainText('٢٧');
 await expect(page.locator('.almeaa-rtl-sqrt')).toBeVisible();
 await page.getByTestId('drill-opt-1').click();
 await expect(grid).toHaveAttribute('data-choice-direction','ltr');
 await expect(page.locator('.katex').first()).toBeVisible();
 await page.getByTestId('drill-opt-1').click();
 await expect(page.getByRole('button',{name:'العودة للوحة التحكم'})).toBeVisible();
 await expect(page.locator('.almeaa-rtl-frac').first()).toBeVisible();
 await expect(page.locator('.katex').first()).toBeVisible();
 await expect(page.getByText('2 / 2',{exact:true})).toBeVisible();
 expect(gradeBody).toEqual({dateKey:'2027-01-02',answers:[1,1]});
});
