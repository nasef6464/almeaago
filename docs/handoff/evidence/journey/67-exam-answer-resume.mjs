import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={calls:[]};
let attemptUrl='';
{
 const {ctx,page}=await newPage(browser,'student-exam-answer');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,200);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3000);
 await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click();
 await page.waitForTimeout(2800);
 let body=await page.locator('body').innerText();
 log.examCard=body.slice(body.indexOf('اختبار SAMAR-TEST'),body.indexOf('اختبار SAMAR-TEST')+400);
 console.log('examCard',log.examCard);
 await page.locator('button,a').filter({hasText:/ابدأ الاختبار|استئناف|متابعة/}).first().click();
 await page.waitForTimeout(3500);
 attemptUrl=page.url();
 body=await page.locator('body').innerText();
 log.resumed={url:attemptUrl,body:body.slice(body.indexOf('اختبار جاري'),body.indexOf('اختبار جاري')+1200)};
 console.log('resumed',JSON.stringify(log.resumed));
 // answer Q1 correct ب5
 await page.locator('button').filter({hasText:/^ب5$/}).first().click();
 await page.waitForTimeout(2500);
 body=await page.locator('body').innerText();
 log.afterQ1=body.slice(body.indexOf('السؤال 1'),body.indexOf('السؤال 1')+600);
 console.log('afterQ1',log.afterQ1);
 // flag for review
 const flag=page.locator('button').filter({hasText:/مراجعة لاحقاً/}).first();
 if(await flag.count()){ await flag.click(); await page.waitForTimeout(2000); }
 // next, answer Q2 wrong (أ9)
 await page.locator('button').filter({hasText:/^التالي$/}).first().click();
 await page.waitForTimeout(1800);
 body=await page.locator('body').innerText();
 log.q2=body.slice(body.indexOf('السؤال 2'),body.indexOf('السؤال 2')+600);
 console.log('q2',log.q2);
 const wrong=page.locator('button').filter({hasText:/^أ9$/}).first();
 if(await wrong.count()){ await wrong.click(); await page.waitForTimeout(2500); }
 await shot(page,'student-exam-answered');
 // save and exit
 await page.locator('button').filter({hasText:/حفظ والاستكمال لاحقًا/}).first().click();
 await page.waitForTimeout(3200);
 body=await page.locator('body').innerText();
 log.afterSaveExit={url:page.url(),body:body.slice(0,1800)};
 console.log('afterSaveExit',JSON.stringify(log.afterSaveExit));
 await shot(page,'student-exam-saved-exit');
 await ctx.close();
}
log.attemptUrl=attemptUrl;
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('67-exam-answer.json',log);
await browser.close();
