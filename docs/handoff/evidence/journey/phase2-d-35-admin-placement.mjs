import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-placement-p2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
console.log('placement',await clickText(page,/أماكن الظهور/,false,3500));
let body=await bodyText(page); out.form={tail:body.slice(-4000),inputs:(await dump(page)).inputs.slice(0,25),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-35-placement-form');
console.log('FORM tail\n',body.slice(-3000)); console.log('inputs',JSON.stringify(out.form.inputs));
const selects=page.locator('select:visible');
for(let i=0;i<await selects.count();i++){
  const opts=await selects.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  console.log('sel',i,opts);
  if(opts.includes('الاختبارات')) await selects.nth(i).selectOption({label:'الاختبارات'}).catch(()=>{});
  const free=opts.find(o=>o.includes('مجاني'));
  if(free) await selects.nth(i).selectOption({label:free}).catch(()=>{});
}
const cbInfo=await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].filter(c=>c.offsetParent).map((c,i)=>({i,label:(c.closest('label')?.innerText||c.parentElement?.innerText||'').trim().slice(0,80),checked:c.checked})));
console.log('checkboxes',JSON.stringify(cbInfo)); out.cbInfo=cbInfo;
const cbs=page.locator('input[type=checkbox]:visible');
for(const info of cbInfo){ if(/ظاهر|إظهار/.test(info.label)&&!info.checked) await cbs.nth(info.i).check().catch(()=>{}); }
console.log('add',await clickText(page,/إضافة مكان الظهور/,false,4500));
body=await bodyText(page); out.after=body.slice(-4000); await dshot(page,'phase2-d-35-placement-added');
console.log('AFTER\n',body.slice(-3000));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-35-admin-placement.json',{out,events});
await browser.close();
