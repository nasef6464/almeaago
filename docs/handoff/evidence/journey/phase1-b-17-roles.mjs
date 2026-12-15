import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={steps:{}};
async function sess(email,label,fn){
 const {ctx,page}=await newPage(browser,label);
 try{ await login(page,email); await page.waitForTimeout(2000); await fn(page); }
 catch(e){ log.steps[label+'Error']=String(e).slice(0,500); try{log.steps[label+'ErrorBody']=(await page.locator('body').innerText()).slice(-1200);}catch(_){} }
 await ctx.close();
}
async function clickText(page,re){ const b=page.locator('button,a').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3500); return true;} return false; }
await sess('<redacted-email>','parent',async page=>{
 let b=await page.locator('body').innerText();
 log.steps.parentLanding={url:page.url(),hasLC2:b.includes('LC2'),tail:b.slice(-2800),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-58-parent');
 await clickText(page,/نتائج|الأبناء/);
 b=await page.locator('body').innerText();
 log.steps.parentResults={hasLC2:b.includes('LC2'),tail:b.slice(-2800)};
 await shot(page,'phase1-b-59-parent-results');
});
await sess('<redacted-email>','teacher',async page=>{
 await clickText(page,/اختباراتي وتكليفاتي/);
 let b=await page.locator('body').innerText();
 log.steps.teacherTests={hasLC2:b.includes('LC2'),tail:b.slice(-2000)};
 await shot(page,'phase1-b-60-teacher-after');
 await clickText(page,/تقارير الحصص والمهارات/);
 b=await page.locator('body').innerText();
 log.steps.teacherReports={hasLC2:b.includes('LC2'),tail:b.slice(-2000)};
 await shot(page,'phase1-b-61-teacher-reports');
});
await sess('<redacted-email>','supervisor',async page=>{
 let b=await page.locator('body').innerText();
 log.steps.supervisorLanding={url:page.url(),hasLC2:b.includes('LC2'),tail:b.slice(-2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-62-supervisor');
 await clickText(page,/اختبارات|تقارير/);
 b=await page.locator('body').innerText();
 log.steps.supervisorTests={hasLC2:b.includes('LC2'),tail:b.slice(-2000)};
 await shot(page,'phase1-b-63-supervisor-tests');
});
await sess('<redacted-email>','director',async page=>{
 let b=await page.locator('body').innerText();
 log.steps.directorLanding={url:page.url(),hasLC2:b.includes('LC2'),tail:b.slice(-2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-64-director');
});
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-17-roles.json',log);
console.log(JSON.stringify(Object.fromEntries(Object.entries(log.steps).map(([k,v])=>[k,typeof v==='object'?{...v,tail:v.tail?.slice(-1100)}:v])),null,1).slice(0,10000));
await browser.close();
