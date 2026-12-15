import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={calls:[],steps:{}};
async function sess(email,label,fn){
 const {ctx,page}=await newPage(browser,label);
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({label,m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
 try{ await login(page,email); await page.waitForTimeout(1500); await fn(page); }
 catch(e){ log.steps[label+'Error']=String(e).slice(0,600); try{log.steps[label+'ErrorBody']=(await page.locator('body').innerText()).slice(-1200);}catch(_){} }
 await ctx.close();
}
await sess('<redacted-email>','coach-create',async page=>{
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(5500);
 await page.locator('button').filter({hasText:/اختبار جديد/}).first().click(); await page.waitForTimeout(3000);
 const d=await dump(page);
 log.steps.coachWizard={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-1800)};
 await shot(page,'phase1-b-66-coach-wizard');
});
await sess('<redacted-email>','admin-archive',async page=>{
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(6500);
 let b=await page.locator('body').innerText();
 const codes=[...b.slice(b.indexOf('الاختبارات المعروضة')).matchAll(/(LC2|LC1|LC3|SAMAR)-[A-Z0-9-]+(?= · الإصدار)/g)].map(m=>m[0]);
 log.steps.codes=codes;
 const idx=codes.indexOf('LC2-EXAM-1');
 if(idx>=0){ await page.locator('button').filter({hasText:/فتح \/ تعديل/}).nth(idx).click(); await page.waitForTimeout(4000); }
 b=await page.locator('body').innerText();
 log.steps.editorVerify=b.includes('LC2-EXAM-1');
 log.steps.editorButtons=(await dump(page)).buttons;
 log.steps.hasArchive=log.steps.editorButtons.some(x=>/أرشف|أرشفة/.test(x));
 await shot(page,'phase1-b-67-editor-no-archive');
 if(log.steps.editorVerify){
   const unpub=page.locator('button').filter({hasText:/^إلغاء النشر$/}).first();
   log.steps.unpublishCount=await unpub.count();
   if(await unpub.count()){ await unpub.click(); await page.waitForTimeout(4000); }
   b=await page.locator('body').innerText();
   log.steps.afterUnpublish={buttons:(await dump(page)).buttons,tail:b.slice(-1400)};
   await shot(page,'phase1-b-68-unpublished');
 }
});
await sess('<redacted-email>','student-after-unpub',async page=>{
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(8000);
 await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(4000);
 const b=await page.locator('body').innerText();
 log.steps.studentAfter={hasLC2:b.includes('LC2'),tail:b.slice(-1800)};
 await shot(page,'phase1-b-69-student-after-unpublish');
});
await sess('<redacted-email>','parent-after-unpub',async page=>{
 await page.waitForTimeout(1500);
 await page.locator('button').filter({hasText:/^نتائج الأبناء$/}).first().click(); await page.waitForTimeout(4000);
 const b=await page.locator('body').innerText();
 log.steps.parentAfter={hasLC2:b.includes('LC2'),tail:b.slice(-1600)};
 await shot(page,'phase1-b-70-parent-history-after');
});
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-18-archive-coach.json',log);
console.log(JSON.stringify({coachInputs:log.steps.coachWizard?.inputs,coachTail:log.steps.coachWizard?.tail?.slice(-900),codes:log.steps.codes,editorButtons:log.steps.editorButtons,hasArchive:log.steps.hasArchive,afterUnpublishButtons:log.steps.afterUnpublish?.buttons,studentAfter:log.steps.studentAfter&&{hasLC2:log.steps.studentAfter.hasLC2,tail:log.steps.studentAfter.tail.slice(-900)},parentAfter:log.steps.parentAfter&&{hasLC2:log.steps.parentAfter.hasLC2,tail:log.steps.parentAfter.tail.slice(-900)},calls:log.calls,errors:Object.keys(log.steps).filter(k=>k.includes('Error'))},null,1).slice(0,9000));
await browser.close();
