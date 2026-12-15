import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={steps:{}};
const PATH='/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515';
async function session(email,label,fn){
 const {ctx,page}=await newPage(browser,label);
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ log.steps[label+'_calls']=log.steps[label+'_calls']||[]; log.steps[label+'_calls'].push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); }});
 try{ await login(page,email); await fn(page); }catch(e){ log.steps[label+'_error']=String(e).slice(0,600); try{log.steps[label+'_errorBody']=(await page.locator('body').innerText()).slice(-1500);}catch(_){} }
 await ctx.close();
}
await session('<redacted-email>','admin-sessions',async page=>{
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const list=await page.locator('body').innerText(); log.steps.adminListFirst=list.slice(list.indexOf('الاختبارات المعروضة'),list.indexOf('الاختبارات المعروضة')+500);
 await page.locator('button').filter({hasText:/^الجلسات$/}).first().click(); await page.waitForTimeout(3000);
 log.steps.sessions={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await page.locator('body').innerText()).slice(-2200)};
 await shot(page,'phase1-b-28-sessions-lc2');
});
await session('<redacted-email>','student-targeted',async page=>{
 await page.goto(BASE+PATH,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
 const tab=page.locator('button').filter({hasText:/^الاختبارات$/}).first(); if(await tab.count()) await tab.click(); await page.waitForTimeout(3000);
 const b=await page.locator('body').innerText();
 log.steps.studentTests={hasLC2:b.includes('LC2'),tail:b.slice(-2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-29-student-targeted-visibility');
 // assessments page too
 await page.goto(BASE+'/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
 const b2=await page.locator('body').innerText();
 log.steps.studentAssessments={hasLC2:b2.includes('LC2'),tail:b2.slice(0,2500)};
 await shot(page,'phase1-b-30-student-assessments');
});
await session('<redacted-email>','teacher-assign',async page=>{
 await page.waitForTimeout(1500);
 const tab=page.locator('button').filter({hasText:/اختباراتي وتكليفاتي/}).first(); if(await tab.count()) await tab.click(); await page.waitForTimeout(3000);
 log.steps.teacherTests={buttons:(await dump(page)).buttons,tail:(await page.locator('body').innerText()).slice(-3000)};
 await shot(page,'phase1-b-31-teacher-tests');
});
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-06-assign-student.json',log);
console.log(JSON.stringify({adminListFirst:log.steps.adminListFirst,sessionsTail:log.steps.sessions?.tail?.slice(-1300),studentHasLC2:log.steps.studentTests?.hasLC2,studentTail:log.steps.studentTests?.tail?.slice(-1200),studentAssessmentsHasLC2:log.steps.studentAssessments?.hasLC2,teacherTail:log.steps.teacherTests?.tail?.slice(-1500),errors:Object.keys(log.steps).filter(k=>k.includes('error'))},null,1));
await browser.close();
