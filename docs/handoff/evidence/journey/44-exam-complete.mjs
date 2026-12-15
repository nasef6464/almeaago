import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-exam-complete');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/assessments"]').first().click();
await page.waitForTimeout(2800);
if(!(await page.locator('body').innerText()).includes('SAMAR-EXAM-1')){
 await page.getByRole('button',{name:/اختبار جديد/}).first().click();
 await page.waitForTimeout(1800);
 await page.locator('input[placeholder*="EXAM-TAH"]').fill('SAMAR-EXAM-1');
 await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').fill('اختبار SAMAR-TEST العادي المجاني');
 await page.locator('textarea').first().fill('تعليمات اختبار SAMAR-TEST');
 await page.getByLabel('مسار الاختبار').selectOption({label:'مسار SAMAR-TEST المعدّل'});
 await page.waitForTimeout(900);
 await page.getByLabel('مادة الاختبار').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
 await page.waitForTimeout(600);
 const mode=page.locator('button').filter({hasText:'وضع اختبار رسمي'}).first();
 if(await mode.count()) await mode.click().catch(()=>{});
 await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1500);
 await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
 // add first 4 questions (Q1..Q4 in order shown)
 for(let i=0;i<4;i++){
   const adds=page.locator('button').filter({hasText:/إضافة للاختبار/});
   console.log('adds remaining',await adds.count());
   await adds.first().click(); await page.waitForTimeout(900);
 }
 let body=await page.locator('body').innerText();
 log.selectedCount=body.match(/إجمالي الأسئلة في الاختبار حالياً: (\d+)/)?.[1];
 console.log('selected',log.selectedCount);
 await shot(page,'admin-exam1-questions-added');
 await page.getByRole('button',{name:/الانتقال للخطوة 4/}).click(); await page.waitForTimeout(2200);
 let d=await dump(page);
 log.steps.step4={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-4000)};
 console.log('step4 buttons',JSON.stringify(d.buttons));
 console.log('step4 inputs',JSON.stringify(d.inputs));
 console.log('step4 tail',log.steps.step4.tail);
 await shot(page,'admin-exam1-step4');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('44-exam-complete.json',log);
await browser.close();
