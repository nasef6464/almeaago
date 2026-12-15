import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={calls:[],steps:{}};
const PATH='/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515';
async function sess(email,label,fn){
 const {ctx,page}=await newPage(browser,label);
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({label,m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
 try{ await login(page,email); await fn(page); }catch(e){ log.steps[label+'Error']=String(e).slice(0,600); try{log.steps[label+'ErrorBody']=(await page.locator('body').innerText()).slice(-1200);}catch(_){} }
 await ctx.close();
}
await sess('<redacted-email>','admin-placement-v3',async page=>{
 for(let i=0;i<5;i++){
   await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(5500);
   const vc=await page.locator('button').filter({hasText:/أماكن الظهور/}).count();
   log.steps['vc_'+i]=vc; if(i>=vc) break;
   await page.locator('button').filter({hasText:/أماكن الظهور/}).nth(i).click(); await page.waitForTimeout(3500);
   const b=await page.locator('body').innerText();
   log.steps['title_'+i]=b.slice(b.indexOf('أماكن ظهور الاختبار'),b.indexOf('أماكن ظهور الاختبار')+140);
   if(b.includes('اختبار LC2')){
     if(b.includes('v3')&&b.includes('المواضع الحالية\n1')){ log.steps.placementAlready=true; break; }
     const selects=page.locator('select');
     if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
     if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
     const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
     await page.locator('button').filter({hasText:/إضافة مكان الظهور/}).first().click(); await page.waitForTimeout(3500);
     log.steps.placementAfter=(await page.locator('body').innerText()).slice(-1000);
     await shot(page,'phase1-b-43-placement-v3');
     break;
   }
 }
});
await sess('<redacted-email>','student-vis-free',async page=>{
 await page.waitForTimeout(1200);
 await page.goto(BASE+PATH,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
 await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(4000);
 const b=await page.locator('body').innerText();
 log.steps.student={hasLC2:b.includes('LC2'),tail:b.slice(-2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-44-student-sees-lc2');
});
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-12-placement-student.json',log);
console.log(JSON.stringify({steps:{...log.steps,student:log.steps.student&&{hasLC2:log.steps.student.hasLC2,tail:log.steps.student.tail.slice(-1400),buttons:log.steps.student.buttons}},calls:log.calls},null,1).slice(0,8000));
await browser.close();
