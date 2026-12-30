import {expect,test} from '@playwright/test';
test('speed drill and completion use the canonical mathematical renderer and original answer indices',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/auth/me', route => route.fulfill({status:401,json:{error:'fixture session not required'}}));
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
});
