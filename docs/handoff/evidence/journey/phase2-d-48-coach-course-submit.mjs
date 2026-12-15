import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-course-submit');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
const row=page.locator('tr').filter({hasText:'دورة P2 من المدرب'}).first();
await row.locator('button').filter({hasText:/تعديل/}).first().click(); await page.waitForTimeout(4000);
await clickText(page,/الأسعار والتجارة/,false,3500);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('اختر نوع العرض')){ console.log('offer select enabled',await sels.nth(i).isEnabled()); if(await sels.nth(i).isEnabled()) await sels.nth(i).selectOption({label:'مجاني'}); } }
await page.waitForTimeout(1000);
console.log('save prices',await clickText(page,/حفظ الأسعار/,false,4500));
let body=await bodyText(page); out.afterPrice=body.slice(-3500); await dshot(page,'phase2-d-48-price-saved');
console.log('AFTER PRICE\n',body.slice(-2800));
// close builder, submit from list
console.log('close',await clickText(page,/إغلاق باني الدورة/,false,3500));
body=await bodyText(page); console.log('LIST tail\n',body.slice(-2200));
const row2=page.locator('tr').filter({hasText:'دورة P2 من المدرب'}).first();
console.log('row2',await row2.count(),await row2.count()?await row2.locator('button').allInnerTexts():'');
const submit=row2.locator('button').filter({hasText:/إرسال للمراجعة/}).first();
if(await submit.count()){ await submit.click(); await page.waitForTimeout(4500); }
body=await bodyText(page); out.afterSubmit=body.slice(-3500); await dshot(page,'phase2-d-48-course-submitted');
console.log('AFTER SUBMIT\n',body.slice(-2800));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-48-coach-course-submit.json',{out,events});
await browser.close();
