import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-video');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,450)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
await clickText(page,/^الدروس$/,true,3000);
// scope
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(3000);
console.log('new lesson',await clickText(page,/إضافة درس جديد/,false,3000));
// form fill
await page.waitForTimeout(2500);
const title=page.locator('input:visible').first(); console.log('first input',await title.evaluate(e=>({type:e.type,ph:e.placeholder})).catch(e=>String(e).slice(0,120)));
await title.fill('درس P2 فيديو من المدرب');
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){
  const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  if(opts.includes('اختر المسار') && await sels.nth(i).isEnabled()) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); console.log('path sel',i,opts,await sels.nth(i).evaluate(e=>e.options[e.selectedIndex]?.text));
}
await page.waitForTimeout(1000);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){
  const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  if(opts.includes('اختر المادة') && await sels.nth(i).isEnabled()) await sels.nth(i).selectOption({label:'الكمي'}); console.log('subj sel',i,opts,await sels.nth(i).evaluate(e=>e.options[e.selectedIndex]?.text));
}
// type فيديو default; duration, description, url
const num=page.locator('input[type=number]:visible').first(); if(await num.count()) await num.fill('5').catch(()=>{});
const ta=page.locator('textarea:visible').first(); if(await ta.count()) await ta.fill('درس فيديو P2 تجريبي من المدرب داخل نطاق الكمي.');
const url=page.locator('input[type=url]:visible').first(); if(await url.count()) await url.fill('https://www.youtube.com/watch?v=aqz-KE-bpKQ');
// checkboxes with labels
const cbInfo=await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].filter(c=>c.offsetParent).map((c,i)=>({i,label:(c.closest('label')?.innerText||c.parentElement?.innerText||'').trim().slice(0,60),checked:c.checked})));
console.log('checkboxes',JSON.stringify(cbInfo)); out.cbInfo=cbInfo;
const cbs=page.locator('input[type=checkbox]:visible');
for(const info of cbInfo){
  if(/الأعداد والعمليات|ظاهر/.test(info.label) && !info.checked){ await cbs.nth(info.i).check().catch(e=>console.log('cb err',info.label,String(e).slice(0,100))); }
}
await dshot(page,'phase2-d-24-coach-lesson-filled');
console.log('save+review',await clickText(page,/حفظ وإرسال للمراجعة/,false,5000));
let body=await bodyText(page); out.afterSave={tail:body.slice(-3500),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-24-coach-lesson-saved');
console.log('AFTER SAVE\n',body.slice(-2800));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-24-coach-video-lesson.json',{out,events});
await browser.close();
