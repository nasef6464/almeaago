import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-exam-submit');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
let body=await bodyText(page); out.list=body.slice(-4000); await dshot(page,'phase2-d-29-coach-exam-list');
console.log('LIST\n',body.slice(-3200));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// row actions for P2
const row=page.locator('tr').filter({hasText:'P2-EXAM-1'}).first();
console.log('row',await row.count(), await row.count()?(await row.innerText()).slice(0,500):'');
if(await row.count()){
  console.log('row btns',await row.locator('button').allInnerTexts());
  const submit=row.locator('button').filter({hasText:/إرسال للمراجعة|مراجعة/}).first();
  if(await submit.count()){ await submit.click(); await page.waitForTimeout(4000); }
  else {
    const open=row.locator('button').first(); await open.click(); await page.waitForTimeout(3500);
    body=await bodyText(page); console.log('OPENED tail\n',body.slice(-2500)); console.log('btns',(await dump(page)).buttons.join(' | '));
    console.log('submit2',await clickText(page,/إرسال للمراجعة/,false,4000));
  }
}
body=await bodyText(page); out.after=body.slice(-4000); await dshot(page,'phase2-d-29-coach-exam-submitted');
console.log('AFTER\n',body.slice(-3000));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-29-coach-assessment-submit.json',{out,events});
await browser.close();
