import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-exam-submit');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
// platform assessments tab via save-exit route link? use dashboard tab param from UI flow
await page.goto(BASE+'/dashboard?tab=platform-assessments',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(3000);
let body=await page.locator('body').innerText();
log.platformTab=body.slice(body.indexOf('اختبارات المنصة'),body.indexOf('اختبارات المنصة')+1200);
console.log('platformTab',log.platformTab);
const resume=page.locator('button,a').filter({hasText:/استكمال اختبار SAMAR-TEST/}).first();
log.resumeVisible=await resume.count();
console.log('resumeVisible',log.resumeVisible);
if(await resume.count()){ await resume.click(); await page.waitForTimeout(3500); }
else{
  // subject card path
  await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(3000);
  await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click();
  await page.waitForTimeout(2800);
  body=await page.locator('body').innerText();
  log.card=body.slice(body.indexOf('اختبار SAMAR-TEST'),body.indexOf('اختبار SAMAR-TEST')+400);
  console.log('card',log.card);
  await page.locator('button,a').filter({hasText:/متابعة الاختبار|ابدأ الاختبار/}).first().click();
  await page.waitForTimeout(3500);
}
body=await page.locator('body').innerText();
log.attempt={url:page.url(),body:body.slice(body.indexOf('اختبار جاري'),body.indexOf('اختبار جاري')+1400)};
console.log('attempt',JSON.stringify(log.attempt));
await shot(page,'student-exam-resumed2');
log.events=events.filter(e=>e.type!=='reqfailed');
save('68-exam-resume.json',log);
await browser.close();
