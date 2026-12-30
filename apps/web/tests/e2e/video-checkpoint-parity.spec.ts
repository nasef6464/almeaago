import {expect,test} from '@playwright/test';
for(const width of [390,820,1440])test(`video checkpoint editor, preview and learner agree at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto('/tests/e2e/fixtures/video-checkpoint-parity.html');
 const verify=async(id:string,dir:'rtl'|'ltr')=>{
   const body=page.getByTestId(id).getByTestId('checkpoint-question-content');
   const grid=body.locator('.automatic-choice-grid');
   await expect(grid).toHaveAttribute('data-choice-direction',dir);
   await expect(body.getByText('سياق السؤال',{exact:true})).toHaveCount(1);
   await expect(body.locator('.learner-stem-layout img')).toHaveCount(1);
   await expect(body.getByText('الإجابة الصحيحة',{exact:false})).toHaveCount(0);
   return await grid.locator('.choice-fit-text').allTextContents();
 };
 for(const dir of ['rtl','ltr'] as const){
   const baseline=await verify('video-preview',dir);
   expect(baseline).toHaveLength(4);if(dir==='rtl')expect(baseline[2]).toContain('٢٧');
   expect(await verify('video-editor',dir)).toEqual(baseline);
   await page.getByRole('button',{name:'فتح الطالب'}).click();expect(await verify('video-student',dir)).toEqual(baseline);
   if(dir==='ltr')await expect(page.getByTestId('video-student').locator('.automatic-choice-grid button').first()).not.toContainText('A');
   await page.getByRole('button',{name:'متابعة بدون إجابة الآن'}).click();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
   if(dir==='rtl')await page.getByRole('button',{name:'تبديل المسار'}).click();
 }
});
