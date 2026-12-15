import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'seed-student-p2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.locator('a').filter({hasText:'مسار القدرات العامة'}).first().click(); await page.waitForTimeout(3500);
console.log('subject',await clickText(page,/^الكمي$/,false,3500));
await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(3200);
let body=await bodyText(page); out.examsTab=body.slice(body.indexOf('حالة الوصول')).slice(0,2200);
console.log('EXAMS\n',out.examsTab.slice(0,1600));
await dshot(page,'phase2-d-39-seed-exams-tab');
console.log('start',await clickText(page,/ابدأ الاختبار/,false,5000));
await page.waitForTimeout(2500);
body=await bodyText(page); out.attempt={url:page.url(),body:body.slice(0,2500)};
console.log('ATTEMPT\n',body.slice(0,1800));
const opt=page.locator('button').filter({hasText:/^ب14$/}).first(); // wrong answer deliberately for parent weak-skill check
console.log('opt ب14',await opt.count());
if(await opt.count()){ await opt.click(); await page.waitForTimeout(2500); }
console.log('submit',await clickText(page,/تسليم الاختبار/,false,3000));
const confirm=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي/}).first();
if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(5000); }
body=await bodyText(page); out.result={url:page.url(),body:body.slice(0,3500)};
await dshot(page,'phase2-d-39-seed-p2-result');
console.log('RESULT\n',body.slice(0,2600));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-39-seed-student-p2-exam.json',{out,events});
await browser.close();
