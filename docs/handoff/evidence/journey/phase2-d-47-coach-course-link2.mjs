import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-link2');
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
let d=await dump(page); console.log('inputs',JSON.stringify(d.inputs,null,1));
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){
  const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  console.log('sel',i,opts);
  const lessonOpt=opts.find(o=>o.includes('درس P2'));
  if(lessonOpt) await sels.nth(i).selectOption({label:lessonOpt});
}
await page.waitForTimeout(1000);
console.log('link lesson',await clickText(page,/^ربط الدرس$/,true,4500));
let body=await bodyText(page); out.afterLink=body.slice(-4000); await dshot(page,'phase2-d-47-lesson-linked');
console.log('AFTER LINK\n',body.slice(-3200));
// pricing tab
console.log('pricing',await clickText(page,/الأسعار والتجارة/,false,3500));
body=await bodyText(page); out.pricing={tail:body.slice(-4000),inputs:(await dump(page)).inputs.slice(0,30),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-47-pricing');
console.log('PRICING\n',body.slice(-3200));
console.log('inputs',JSON.stringify(out.pricing.inputs));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-47-coach-course-link2.json',{out,events});
await browser.close();
