import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-publish-p2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={actions:[]};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
let body=await bodyText(page); out.list=body.slice(body.indexOf('الاختبارات المعروضة'),body.indexOf('الاختبارات المعروضة')+1200);
console.log('LIST',out.list);
console.log('open',await clickText(page,/فتح \/ تعديل/,false,4000));
body=await bodyText(page); console.log('EDITOR btns',(await dump(page)).buttons.join(' | '));
for(const label of ['اعتماد','نشر','نشر الاختبار','اعتماد ونشر']){
  const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
  if(await btn.count()){
    await btn.click(); await page.waitForTimeout(3500);
    body=await bodyText(page);
    out.actions.push({label,tail:body.slice(-900),buttons:(await dump(page)).buttons.slice(0,20)});
    console.log('did',label,'btns',(await dump(page)).buttons.slice(0,16).join(' | '));
    await dshot(page,'phase2-d-31-admin-exam-'+label);
  } else console.log('no button',label);
}
// back to list, placement
console.log('back',await clickText(page,/العودة لمركز الاختبارات/,false,4000));
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
body=await bodyText(page); out.listAfter=body.slice(body.indexOf('الاختبارات المعروضة'),body.indexOf('الاختبارات المعروضة')+1400);
console.log('LIST AFTER',out.listAfter);
console.log('btns',(await dump(page)).buttons.join(' | '));
console.log('placement btn',await clickText(page,/أماكن الظهور/,false,3000));
body=await bodyText(page); out.placementForm={tail:body.slice(-3500),inputs:(await dump(page)).inputs.slice(0,25),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-31-admin-placement-form');
console.log('PLACEMENT FORM tail\n',body.slice(-2600));
console.log('inputs',JSON.stringify(out.placementForm.inputs));
const selects=page.locator('select:visible');
for(let i=0;i<await selects.count();i++){
  const opts=await selects.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  console.log('sel',i,opts);
  if(opts.includes('الاختبارات')) await selects.nth(i).selectOption({label:'الاختبارات'}).catch(()=>{});
  if(opts.some(o=>o.includes('مجاني'))) { const lbl=opts.find(o=>o.includes('مجاني')); await selects.nth(i).selectOption({label:lbl}).catch(()=>{}); }
}
const cbs=page.locator('input[type=checkbox]:visible');
for(let i=0;i<await cbs.count();i++){ if(!(await cbs.nth(i).isChecked())) await cbs.nth(i).check().catch(()=>{}); }
console.log('add placement',await clickText(page,/إضافة مكان الظهور/,false,4000));
body=await bodyText(page); out.placementAfter=body.slice(-3500); await dshot(page,'phase2-d-31-admin-placement-added');
console.log('PLACEMENT AFTER\n',body.slice(-2600));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-31-admin-publish-p2-exam.json',{out,events});
await browser.close();
