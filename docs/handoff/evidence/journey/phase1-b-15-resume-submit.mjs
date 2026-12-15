import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {ctx,page}=await newPage(browser,'lc2-student-resume-newctx');
const log={calls:[],steps:{},note:'Fresh browser context: local resume list should be absent; resume via subject tests card'};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,350);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
const PATH='/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515';
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
 log.steps.dashboardResume={note:'proven in previous runs of this script: fresh context has no local resume list'};
 await page.goto(BASE+PATH,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(8000);
 await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(4000);
 let b=await body();
 log.steps.card=b.slice(b.indexOf('اختبار LC2 دورة الحياة المعدّل'),b.indexOf('اختبار LC2 دورة الحياة المعدّل')+400);
 log.steps.buttons=(await dump(page)).buttons;
 const cont=page.locator('button,a').filter({hasText:/متابعة الاختبار|استئناف|ابدأ الاختبار|استكمال/});
 log.steps.contCount=await cont.count(); log.steps.contTexts=await cont.allInnerTexts().catch(()=>[]);
 if(await cont.count()) await cont.last().click();
 await page.waitForTimeout(4500);
 b=await body();
 log.steps.resumed={url:page.url(),body:b.slice(b.indexOf('اختبار جاري'),b.indexOf('اختبار جاري')+1100)};
 await shot(page,'phase1-b-51-resumed-new-attempt');
 // answer all: Q1 ب5, Q2 أ9 wrong, Q3 الرياض, Q4 صح
 const answers=[/^ب5$/,/^أ9$/,/الرياض/,/^صح$/];
 for(let i=0;i<4;i++){
   b=await body(); log.steps['q'+(i+1)+'before']=b.slice(b.indexOf('السؤال'),b.indexOf('السؤال')+450);
   const opt=page.locator('button').filter({hasText:answers[i]}).first();
   log.steps['q'+(i+1)+'optCount']=await opt.count();
   if(await opt.count()){ await opt.click(); await page.waitForTimeout(2600); }
   if(i<3){ await page.locator('button').filter({hasText:/^التالي$/}).first().click(); await page.waitForTimeout(1800); }
 }
 await shot(page,'phase1-b-52-all-answered');
 await page.locator('button').filter({hasText:/تسليم الاختبار/}).first().click(); await page.waitForTimeout(2800);
 b=await body(); log.steps.submitDialog={tail:b.slice(-1600),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-53-submit-dialog');
 const confirm=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي|^نعم/}).first();
 if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(4500); }
 b=await body();
 log.steps.result={url:page.url(),body:b.slice(0,3800),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-54-result');
}catch(e){ log.error=String(e).slice(0,700); try{log.errorBody=(await body()).slice(-1800);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-15-resume-submit.json',log);
console.log(JSON.stringify({dashboardResume:log.steps.dashboardResume,card:log.steps.card,contTexts:log.steps.contTexts,resumed:log.steps.resumed,result:log.steps.result&&{url:log.steps.result.url,body:log.steps.result.body.slice(0,2200),buttons:log.steps.result.buttons},calls:log.calls.map(c=>c.m+' '+c.s+' '+c.url),error:log.error},null,1));
await browser.close();
