import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {ctx,page}=await newPage(browser,'lc2-student1');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
const PATH='/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515';
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(1200);
 await page.goto(BASE+PATH,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
 await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(4000);
 let b=await body();
 log.steps.card=b.slice(b.indexOf('اختبار LC2'),b.indexOf('اختبار LC2')+500);
 log.steps.buttons=(await dump(page)).buttons;
 await shot(page,'phase1-b-46-student-card-lc2');
 // start button: likely ابدأ الاختبار; choose last such if multiple (LC2 after SAMAR exhausted)
 const starts=page.locator('button,a').filter({hasText:/ابدأ الاختبار|بدء الاختبار|ابدأ$/});
 log.steps.startCount=await starts.count();
 log.steps.startTexts=await starts.allInnerTexts().catch(()=>[]);
 if(await starts.count()) await starts.last().click();
 await page.waitForTimeout(4500);
 b=await body();
 log.steps.attemptStart={url:page.url(),body:b.slice(0,2800),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-47-attempt1-start');
 // answer Q1 correct ب5
 const q1=page.locator('button').filter({hasText:/^ب5$/}).first();
 log.steps.q1Count=await q1.count();
 if(await q1.count()){ await q1.click(); await page.waitForTimeout(2800); }
 b=await body(); log.steps.afterQ1=b.slice(b.indexOf('السؤال 1'),b.indexOf('السؤال 1')+700);
 const flag=page.locator('button').filter({hasText:/مراجعة لاحقاً|مراجعة لاحقًا/}).first();
 if(await flag.count()){ await flag.click(); await page.waitForTimeout(1800); log.steps.flagged=true; }
 await page.locator('button').filter({hasText:/^التالي$/}).first().click(); await page.waitForTimeout(2000);
 b=await body(); log.steps.q2=b.slice(b.indexOf('السؤال 2'),b.indexOf('السؤال 2')+700);
 const wrong=page.locator('button').filter({hasText:/^أ9$/}).first();
 if(await wrong.count()){ await wrong.click(); await page.waitForTimeout(2800); log.steps.q2AnsweredWrong=true; }
 await shot(page,'phase1-b-48-attempt1-answered');
 const saveExit=page.locator('button').filter({hasText:/حفظ والاستكمال لاحقًا|حفظ والخروج|استكمال لاحق/}).first();
 log.steps.saveExitCount=await saveExit.count();
 if(await saveExit.count()){ await saveExit.click(); await page.waitForTimeout(4000); }
 b=await body();
 log.steps.afterSaveExit={url:page.url(),body:b.slice(0,2500),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-49-saved-exit');
}catch(e){ log.error=String(e).slice(0,700); try{log.errorBody=(await body()).slice(-1800);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-14-student-attempt1.json',log);
console.log(JSON.stringify({card:log.steps.card,startCount:log.steps.startCount,startTexts:log.steps.startTexts,attemptUrl:log.steps.attemptStart?.url,attemptBody:log.steps.attemptStart?.body?.slice(0,1200),afterQ1:log.steps.afterQ1,q2:log.steps.q2,afterSaveExit:log.steps.afterSaveExit&&{url:log.steps.afterSaveExit.url,body:log.steps.afterSaveExit.body.slice(0,1200)},calls:log.calls,error:log.error},null,1));
await browser.close();
