import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-retry');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
const body=async()=>await page.locator('body').innerText();
const PATH='/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515';
async function gotoCard(){
 await page.goto(BASE+PATH,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(8000);
 await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(4000);
 const b=await body();
 return b.slice(b.indexOf('اختبار LC2 دورة الحياة المعدّل'),b.indexOf('اختبار LC2 دورة الحياة المعدّل')+420);
}
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(1200);
 log.steps.cardBeforeRetry=await gotoCard();
 log.steps.buttonsBefore=(await dump(page)).buttons;
 const cont=page.locator('button,a').filter({hasText:/متابعة الاختبار|إعادة الاختبار|ابدأ الاختبار/});
 log.steps.contTexts=await cont.allInnerTexts().catch(()=>[]);
 if(await cont.count()) await cont.last().click();
 await page.waitForTimeout(4500);
 let b=await body();
 log.steps.attempt3={url:page.url(),body:b.slice(b.indexOf('اختبار جاري'),b.indexOf('اختبار جاري')+700)};
 await shot(page,'phase1-b-55-attempt3-retry');
 const answers=[/^ب5$/,/^ج20$/,/الرياض/,/صح/];
 for(let i=0;i<4;i++){
   b=await body(); log.steps['q'+(i+1)]=b.slice(b.indexOf('السؤال'),b.indexOf('السؤال')+420);
   const opt=page.locator('button').filter({hasText:answers[i]}).first();
   log.steps['q'+(i+1)+'opt']=await opt.count();
   if(await opt.count()){ await opt.click(); await page.waitForTimeout(2600); }
   if(i<3){ await page.locator('button').filter({hasText:/^التالي$/}).first().click(); await page.waitForTimeout(1800); }
 }
 await page.locator('button').filter({hasText:/تسليم الاختبار/}).first().click(); await page.waitForTimeout(2800);
 const confirm=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي|^نعم/}).first();
 if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(4500); }
 b=await body();
 log.steps.result3={url:page.url(),body:b.slice(0,2200)};
 await shot(page,'phase1-b-56-result3');
 log.steps.cardAfterExhaust=await gotoCard();
 log.steps.buttonsAfter=(await dump(page)).buttons;
 await shot(page,'phase1-b-57-exhausted-card');
}catch(e){ log.error=String(e).slice(0,700); try{log.errorBody=(await body()).slice(-1500);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-16-retry.json',log);
console.log(JSON.stringify({cardBeforeRetry:log.steps.cardBeforeRetry,contTexts:log.steps.contTexts,attempt3:log.steps.attempt3,result3:log.steps.result3&&{url:log.steps.result3.url,body:log.steps.result3.body.slice(0,1100)},cardAfterExhaust:log.steps.cardAfterExhaust,buttonsAfter:log.steps.buttonsAfter,calls:log.calls,error:log.error},null,1));
await browser.close();
