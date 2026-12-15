import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-course2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(3500);
let body=await bodyText(page);
if(body.includes('دورة P2 من المدرب')){ console.log('course exists'); out.exists=true; }
else{
  console.log('new course',await clickText(page,/إنشاء دورة جديدة/,false,3500));
  await page.locator('input[placeholder*="أساسيات الكمي"]').fill('دورة P2 من المدرب');
  sels=page.locator('select:visible');
  for(let i=0;i<await sels.count();i++){
    const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
    if(opts.includes('اختر المسار')&&await sels.nth(i).isEnabled()) await sels.nth(i).selectOption({label:'مسار القدرات العامة'});
  }
  await page.waitForTimeout(1000);
  sels=page.locator('select:visible');
  for(let i=0;i<await sels.count();i++){
    const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
    if(opts.includes('اختر المادة')&&await sels.nth(i).isEnabled()) await sels.nth(i).selectOption({label:'الكمي'});
  }
  const instr=page.locator('input[placeholder*="فريق المنصة"]').first(); if(await instr.count()) await instr.fill('مدرب P2');
  const ta=page.locator('textarea[placeholder*="وصف مختصر"]').first(); if(await ta.count()) await ta.fill('دورة P2 تجريبية من المدرب داخل نطاق الكمي.');
  const cbInfo=await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].filter(c=>c.offsetParent).map((c,i)=>({i,label:(c.closest('label')?.innerText||c.parentElement?.parentElement?.innerText||'').trim().slice(0,100),checked:c.checked})));
  console.log('checkboxes',JSON.stringify(cbInfo)); out.cbInfo=cbInfo;
  const cbs=page.locator('input[type=checkbox]:visible');
  for(const info of cbInfo){ if(/ظاهر|إظهار|مجاني|الأعداد والعمليات/.test(info.label)&&!info.checked) await cbs.nth(info.i).check().catch(()=>{}); }
  await dshot(page,'phase2-d-44-coach-course-filled');
  console.log('save draft',await clickText(page,/حفظ كمسودة/,false,5000));
  body=await bodyText(page); out.afterSave={tail:body.slice(-4000),buttons:(await dump(page)).buttons.slice(0,60)};
  await dshot(page,'phase2-d-44-coach-course-saved');
  console.log('AFTER SAVE\n',body.slice(-3200));
}
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-44-coach-course-create.json',{out,events});
await browser.close();
