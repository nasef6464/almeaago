import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {ctx,page}=await newPage(browser,'c-student-timed');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({t:Date.now(),m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515&tab=exams',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(12000);
 let b=await body();
 if(!b.includes('LC3')){ await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(12000); b=await body(); }
 log.steps.list={hasLC3:b.includes('LC3'),tail:b.slice(-1800),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-16-list-with-lc3');
 // click start inside LC3 card: find buttons ابدأ and pick one whose ancestor contains LC3
 const started=await page.evaluate(()=>{
   const btns=[...document.querySelectorAll('button')].filter(x=>/ابدأ الاختبار/.test(x.innerText));
   for(const btn of btns){ let el=btn; for(let i=0;i<8&&el;i++){ if(el.innerText&&el.innerText.includes('LC3')){ btn.click(); return 'clicked-lc3'; } el=el.parentElement; } }
   return 'not-found:'+btns.length;
 });
 log.steps.startClick=started; log.steps.startAt=new Date().toISOString();
 await page.waitForTimeout(6000);
 b=await body();
 log.steps.attempt={url:page.url(),body:b.slice(0,2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-16-attempt-start');
 // answer first option-like button (ب5 if present else first option)
 const opt=page.locator('button').filter({hasText:/^ب5$/}).first();
 if(await opt.count()){ await opt.click(); await page.waitForTimeout(300); await opt.click().catch(()=>{}); }
 log.steps.answeredAt=new Date().toISOString();
 await page.waitForTimeout(3000);
 log.steps.afterAnswer={body:(await body()).slice(0,1800),buttons:(await dump(page)).buttons};
 // reload during attempt
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(7000);
 log.steps.afterReload={url:page.url(),body:(await body()).slice(0,2200),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-16-after-reload');
 // wait for expiry: total 60s from start + buffer
 const elapsed=Date.now()-Date.parse(log.steps.startAt);
 const waitMore=Math.max(0,75000-elapsed);
 log.steps.waitForExpiryMs=waitMore;
 await page.waitForTimeout(waitMore);
 log.steps.afterExpiry={url:page.url(),body:(await body()).slice(0,2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-16-after-expiry');
 // try submit if present (double)
 const sub=page.locator('button').filter({hasText:/تسليم الاختبار/}).first();
 log.steps.submitExists=await sub.count()>0;
 if(await sub.count()){ await sub.click().catch(()=>{}); await page.waitForTimeout(2500);
   log.steps.submitDialog={body:(await body()).slice(-1500),buttons:(await dump(page)).buttons};
   const conf=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي/}).first();
   if(await conf.count()){ await conf.click().catch(()=>{}); await page.waitForTimeout(300); await conf.click().catch(()=>{}); await page.waitForTimeout(5000); }
   log.steps.afterSubmit={url:page.url(),body:(await body()).slice(0,2500),buttons:(await dump(page)).buttons};
   await shot(page,'phase1-c-16-after-submit');
 }
}catch(e){ log.error=String(e).slice(0,900); await shot(page,'phase1-c-16-error'); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-16-student-timed-attempt.json',log);
console.log(JSON.stringify({listHasLC3:log.steps.list?.hasLC3,listTail:log.steps.list?.tail?.slice(-900),start:log.steps.startClick,attemptUrl:log.steps.attempt?.url,attemptBody:log.steps.attempt?.body?.slice(0,900),afterReload:log.steps.afterReload?.body?.slice(0,900),afterExpiry:log.steps.afterExpiry?.body?.slice(0,1200),submitExists:log.steps.submitExists,afterSubmit:log.steps.afterSubmit,calls:log.calls,error:log.error},null,1));
await browser.close();
