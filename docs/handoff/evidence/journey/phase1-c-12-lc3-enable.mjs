import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-enable');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,350);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1400);
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2000);
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(6000);
 await page.locator('input[placeholder*="بحث"]').first().fill('LC3-TIMED-1'); await page.waitForTimeout(2500);
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(5000);
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 await tab.click(); await page.waitForTimeout(3000);
 log.steps.inputs=(await dump(page)).inputs;
 log.steps.radios=await page.locator('input[type=radio]').evaluateAll(els=>els.map(e=>({checked:e.checked,name:e.name,value:e.value,label:e.closest('label')?.innerText||''}))).catch(()=>[]);
 log.steps.before=await tail();
 for(const txt of ['ساهر','جميع الطلاب']){
   const lab=page.locator('label').filter({hasText:new RegExp('^'+txt)}).first();
   log.steps['label_'+txt]=await lab.count()>0;
   if(await lab.count()){ await lab.click().catch(()=>{}); await page.waitForTimeout(1200); }
 }
 log.steps.radiosAfter=await page.locator('input[type=radio]').evaluateAll(els=>els.map(e=>({checked:e.checked,value:e.value,label:e.closest('label')?.innerText||''}))).catch(()=>[]);
 const en=page.locator('button').filter({hasText:/^إتاحة الاختبار$/}).first();
 log.steps.enableEnabled1=await en.isEnabled().catch(()=>null);
 const sv=page.locator('button').filter({hasText:/^حفظ الإعدادات$/}).first();
 if(await sv.count()){ await sv.click(); await page.waitForTimeout(4000); log.steps.afterSaveSettings=await tail(); }
 log.steps.enableEnabled2=await en.isEnabled().catch(()=>null);
 await shot(page,'phase1-c-12-enable-tab');
 if(log.steps.enableEnabled2){ await en.click(); await page.waitForTimeout(5000); log.steps.afterEnable=await tail(); await shot(page,'phase1-c-12-after-enable'); }
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-12-lc3-enable.json',log);
console.log(JSON.stringify({radios:log.steps.radios,radiosAfter:log.steps.radiosAfter,enable1:log.steps.enableEnabled1,afterSave:log.steps.afterSaveSettings?.slice(-500),enable2:log.steps.enableEnabled2,afterEnable:log.steps.afterEnable?.slice(-500),calls:log.calls,error:log.error},null,1));
await browser.close();
