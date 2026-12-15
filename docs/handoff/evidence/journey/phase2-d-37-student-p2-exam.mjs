import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-exam-take');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
// global search for lesson
console.log('search btn',await clickText(page,/فتح البحث/,false,2000));
const searchInput=page.locator('input[placeholder*="ابحث"],input[type=search]:visible').first();
console.log('search input',await searchInput.count());
if(await searchInput.count()){ await searchInput.fill('درس P2'); await page.waitForTimeout(3500); }
let body=await bodyText(page); out.search=body.slice(0,3000); await dshot(page,'phase2-d-37-search-lesson');
console.log('SEARCH hasLesson',body.includes('درس P2 فيديو'),'\n',body.slice(0,2000));
await page.keyboard.press('Escape'); await page.waitForTimeout(800);
// to qudrat subject exams
await page.locator('a').filter({hasText:'مسار القدرات العامة'}).first().click(); await page.waitForTimeout(3500);
await clickText(page,/^الكمي$/,false,3500);
await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(3200);
console.log('start',await clickText(page,/ابدأ الاختبار/,false,5000));
await page.waitForTimeout(2500);
body=await bodyText(page); out.attempt={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-37-p2-exam-start');
console.log('ATTEMPT',page.url(),'\n',body.slice(0,2200));
const opt=page.locator('button').filter({hasText:/^ج15$/}).first();
console.log('opt ج15',await opt.count());
if(await opt.count()){ await opt.click(); await page.waitForTimeout(2500); }
await dshot(page,'phase2-d-37-p2-exam-answered');
console.log('submit',await clickText(page,/تسليم الاختبار/,false,3000));
body=await bodyText(page); console.log('SUBMIT DIALOG\n',body.slice(-1400));
const confirm=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي/}).first();
if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(5000); }
body=await bodyText(page); out.result={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-37-p2-exam-result');
console.log('RESULT',page.url(),'\n',body.slice(0,3000));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-37-student-p2-exam.json',{out,events});
await browser.close();
