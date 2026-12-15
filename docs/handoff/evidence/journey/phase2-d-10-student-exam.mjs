import {launch,litePage as newPage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'p2-exam');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
await login(page,'<redacted-email>'); await page.waitForTimeout(1000);
await page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first().click(); await page.waitForTimeout(2800);
await clickText(page,/مادة SAMAR-TEST/,false,2800);
await page.locator('button').filter({hasText:/^الاختبارات$/}).first().click(); await page.waitForTimeout(2800);
await dshot(page,'phase2-d-10-exams-tab');
let body=await bodyText(page); out.examsTab=body.slice(body.indexOf('حالة الوصول')).slice(0,2200);
console.log('EXAMS TAB\n',out.examsTab);
const startBtn=page.locator('button,a').filter({hasText:/ابدأ الاختبار/}).first();
await startBtn.click(); await page.waitForTimeout(4000);
body=await bodyText(page); out.attemptStart={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-10-exam-start');
console.log('ATTEMPT',page.url(),'\n',body.slice(0,2200));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// answer 4 questions
const answers=[/^ب5$/,/^أ9$/,/^ب.*الرياض/,/^صح$/];
for(let i=0;i<4;i++){
  body=await bodyText(page);
  console.log('Q'+(i+1),body.slice(body.indexOf('السؤال'),body.indexOf('السؤال')+400).replace(/\n/g,' / '));
  let opt=page.locator('button').filter({hasText:answers[i]}).first();
  if(!(await opt.count())) opt=page.locator('button').filter({hasText:/^[أبجد]/}).first();
  console.log(' opt count',await opt.count(), await opt.count()?await opt.innerText():'');
  if(await opt.count()){ await opt.click(); await page.waitForTimeout(2200); }
  if(i===0){ const flag=page.locator('button').filter({hasText:/مراجعة لاحقاً|علم|تعليم/}).first(); if(await flag.count()){ await flag.click(); await page.waitForTimeout(1500); console.log(' flagged'); } }
  await dshot(page,'phase2-d-10-exam-q'+(i+1));
  const next=page.locator('button').filter({hasText:/^التالي$/}).first();
  if(await next.count() && i<3){ await next.click(); await page.waitForTimeout(1600); }
}
body=await bodyText(page); out.beforeSubmit=body.slice(0,2500);
console.log('BEFORE SUBMIT btns',(await dump(page)).buttons.join(' | '));
console.log('submit click',await clickText(page,/تسليم الاختبار/,false,2800));
body=await bodyText(page); out.submitDialog={body:body.slice(-1800),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-10-submit-dialog');
console.log('SUBMIT DIALOG\n',body.slice(-1400));
const confirm=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي|^نعم/}).first();
if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(4500); }
body=await bodyText(page); out.result={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-10-exam-result');
console.log('RESULT',page.url(),'\n',body.slice(0,3000));
step('exam-result',/%|نتيج/.test(body),page.url());
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-10-student-exam.json',{out,events});
await browser.close();
