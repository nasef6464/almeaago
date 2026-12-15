import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-exam-result');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
// resume attempt3 via its URL (already created by متابعة in previous step; human bookmark)
await page.goto(BASE+'/assessment-attempts/01a26ba8-2acf-7067-b24d-0b5319a27daf',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(3500);
let body=await page.locator('body').innerText();
log.attemptStart=body.slice(body.indexOf('اختبار جاري'),body.indexOf('اختبار جاري')+800);
console.log('attemptStart',log.attemptStart);
const answers=[/^ب5$/,/^أ9$/,/^ب.*الرياض/];
for(let i=0;i<3;i++){
  const opt=page.locator('button').filter({hasText:answers[i]}).first();
  console.log('q',i+1,'opt count',await opt.count());
  if(await opt.count()){ await opt.click(); await page.waitForTimeout(2000); }
  if(i===0){ const flag=page.locator('button').filter({hasText:/مراجعة لاحقاً/}).first(); if(await flag.count()){ await flag.click(); await page.waitForTimeout(1500); } }
  await page.locator('button').filter({hasText:/^التالي$/}).first().click();
  await page.waitForTimeout(1600);
  body=await page.locator('body').innerText();
  console.log('now',body.slice(body.indexOf('السؤال'),body.indexOf('السؤال')+300));
}
// Q4 صح
const q4=page.locator('button').filter({hasText:/صح/}).first();
console.log('q4 buttons',JSON.stringify((await dump(page)).buttons));
if(await q4.count()){ await q4.click(); await page.waitForTimeout(2000); }
await shot(page,'student-exam-all-answered');
// submit
await page.locator('button').filter({hasText:/تسليم الاختبار/}).first().click();
await page.waitForTimeout(2500);
body=await page.locator('body').innerText();
log.submitDialog={body:body.slice(-1800),buttons:(await dump(page)).buttons};
console.log('submitDialog',JSON.stringify(log.submitDialog));
await shot(page,'student-exam-submit-dialog');
// confirm if needed
const confirm=page.locator('button').filter({hasText:/تأكيد التسليم|نعم|تسليم نهائي/}).first();
if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(4000); }
body=await page.locator('body').innerText();
log.result={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons};
console.log('result',JSON.stringify(log.result));
await shot(page,'student-exam-result');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('69-exam-result.json',log);
await browser.close();
