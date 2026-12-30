import {expect,test} from '@playwright/test';
test('teacher and learner share full pinned content and preserve persisted indices',async({page})=>{
 await page.goto('/tests/e2e/fixtures/classroom-display-parity.html');
 for(const width of [390,820,1440]){
   await page.setViewportSize({width,height:844});
   for(const id of ['teacher','learner']){
     const card=page.getByTestId(id);
     await expect(card.getByText('قطعة مستقلة',{exact:true})).toBeVisible();
     await expect(card.getByRole('img',{name:'رسم الاختبار'})).toBeVisible();
     await expect(card.locator('.automatic-choice-grid')).toHaveAttribute('data-choice-direction','rtl');
     await expect(card.locator('.choice-fit-text').last()).toContainText('٢٧');
     await expect(card.getByText('شرح لا يظهر قبل الكشف')).toHaveCount(0);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 }
 await page.getByTestId('classroom-answer-0-3').click();
 await expect(page.getByTestId('selected')).toHaveText('3');
 await page.getByRole('button',{name:'تبديل المضمن'}).click();
 for(const id of ['teacher','learner']){
   const card=page.getByTestId(id);
   await expect(card.getByText('قطعة مستقلة',{exact:true})).toBeVisible();
   await expect(card.getByRole('img',{name:'رسم الاختبار'})).toBeVisible();
   await expect(card.getByRole('img',{name:/صورة الخيار/})).toHaveCount(0);
   await expect(card.locator('.choice-fit-text').last()).toContainText('٢٧');
 }
 await page.getByRole('button',{name:'تبديل النص'}).click();
 for(const id of ['teacher','learner']) await expect(page.getByTestId(id).locator('.choice-fit-text')).toHaveCount(0);
 await page.getByRole('button',{name:'كشف الحل'}).click();
 await expect(page.getByTestId('teacher').getByText('شرح لا يظهر قبل الكشف')).toBeVisible();
 await expect(page.getByTestId('classroom-answer-0-1')).toBeDisabled();
});
