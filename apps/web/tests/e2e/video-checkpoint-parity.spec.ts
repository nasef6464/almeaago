import {expect,test,type Page} from '@playwright/test';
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
   // The editor carries the same rewatch policy the player enforces below:
   // fail action plus the exact rewind second, not a display-only label.
   const editor=page.getByTestId('video-editor');
   await expect(editor.locator('select')).toHaveValue('rewatch');
   await expect(editor.getByText('الرجوع إلى: ثانية').locator('input')).toHaveValue('2');
   await page.getByRole('button',{name:'فتح الطالب'}).click();expect(await verify('video-student',dir)).toEqual(baseline);
   if(dir==='ltr')await expect(page.getByTestId('video-student').locator('.automatic-choice-grid button').first()).not.toContainText('A');
   await page.getByRole('button',{name:'متابعة بدون إجابة الآن'}).click();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
   if(dir==='rtl')await page.getByRole('button',{name:'تبديل المسار'}).click();
 }
});

// Same bank-pinned rewatch checkpoint (stem figure + passage) in the shared
// player: the author preview has no key, so its pick is ungraded and must
// resume in place; a graded student failure must rewind to the rewatch
// second and stay unanswered so the checkpoint is asked again.
test('rewatch checkpoint: author preview is ungraded without rewind, student failure rewinds',async({page})=>{
 await page.setViewportSize({width:820,height:1000});
 await page.goto('/tests/e2e/fixtures/video-checkpoint-parity.html');
 const openCheckpoint=async(mode:'author'|'student')=>{
   await page.getByRole('button',{name:mode==='author'?'فتح إعادة المشاهدة كمعاينة مؤلف':'فتح إعادة المشاهدة كطالب'}).click();
   const section=page.getByTestId('video-rewatch');
   const video=section.locator('video');
   await expect.poll(()=>video.evaluate((element:HTMLVideoElement)=>element.readyState)).toBeGreaterThanOrEqual(1);
   await section.getByRole('button',{name:'الذهاب لنقطة سؤال إعادة المشاهدة'}).click();
   const body=section.getByTestId('checkpoint-question-content');
   await expect(body).toBeVisible();
   // Figure and passage survive into the player overlay in both modes.
   await expect(body.getByText('سياق السؤال',{exact:true})).toHaveCount(1);
   await expect(body.locator('.learner-stem-layout img')).toHaveCount(1);
   await expect(body.locator('.automatic-choice-grid')).toHaveAttribute('data-choice-direction','rtl');
   const choices=await body.locator('.choice-fit-text').allTextContents();
   expect(choices).toHaveLength(4);expect(choices[2]).toContain('٢٧');
   await expect(body.getByText('الإجابة الصحيحة',{exact:false})).toHaveCount(0);
   return section;
 };
 const playerTime=async(section:ReturnType<Page['getByTestId']>)=>Number(await section.getByTestId('rewatch-time').textContent());

 const author=await openCheckpoint('author');
 await author.locator('.automatic-choice-grid button').first().click();
 await expect(author.getByText('معاينة فقط: هذا سؤال من بنك الأسئلة ويُصحَّح على الخادم عند الطالب.',{exact:true})).toBeVisible();
 await expect(author.getByText('إجابة غير صحيحة',{exact:false})).toHaveCount(0);
 // Ungraded completes the checkpoint and resumes without rewinding.
 await expect(author.getByTestId('checkpoint-question-content')).toHaveCount(0,{timeout:10000});
 await expect(author.getByTestId('rewatch-answered')).toHaveText('author:synth-rewatch:false');
 await expect.poll(()=>playerTime(author)).toBeGreaterThanOrEqual(6);

 const student=await openCheckpoint('student');
 await student.locator('.automatic-choice-grid button').first().click();
 await expect(student.getByText('إجابة غير صحيحة. ستعود لمراجعة الشرح ثم تعيد المحاولة.',{exact:true})).toBeVisible();
 await expect(student.getByTestId('checkpoint-question-content')).toHaveCount(0,{timeout:10000});
 // Graded failure rewinds to the rewatch second (2s, before the 6s
 // checkpoint) and records no completion, so it will be asked again.
 await expect.poll(()=>playerTime(student)).toBeLessThan(6);
 expect(await playerTime(student)).toBeGreaterThanOrEqual(2);
 await expect(student.getByTestId('rewatch-answered')).toHaveText('author:synth-rewatch:false');
});
