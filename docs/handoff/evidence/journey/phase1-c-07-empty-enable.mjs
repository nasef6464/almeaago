import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-empty-enable');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1600);
try{
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 await page.locator('input[placeholder*="بحث"]').first().fill('LC3-EMPTY-1'); await page.waitForTimeout(2000);
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
 // submit for review (empty)
 const sub=page.locator('button').filter({hasText:/^إرسال للمراجعة$/}).first();
 log.submitExists=await sub.count()>0;
 if(await sub.count()){ await sub.click(); await page.waitForTimeout(3500); log.afterSubmit={tail:await tail(),buttons:(await dump(page)).buttons}; await shot(page,'phase1-c-07-after-submit'); }
 // if back to list, reopen
 if(!(await page.locator('button').filter({hasText:'الصلاحيات والنشر'}).count())){
   await page.locator('input[placeholder*="بحث"]').first().fill('LC3-EMPTY-1').catch(()=>{}); await page.waitForTimeout(1500);
   await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
 }
 log.reopenButtons=(await dump(page)).buttons;
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(2000); }
 const en=page.locator('button').filter({hasText:/^إتاحة الاختبار$/}).first();
 log.enableExists=await en.count()>0; log.enableEnabled=await en.isEnabled().catch(()=>null);
 if(await en.count()){ await en.click(); await page.waitForTimeout(4000); log.afterEnable={tail:await tail(),buttons:(await dump(page)).buttons}; await shot(page,'phase1-c-07-after-enable'); }
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-07-empty-enable.json',log);
console.log(JSON.stringify({submit:log.submitExists,afterSubmit:log.afterSubmit?.tail?.slice(-500),reopen:log.reopenButtons,enable:log.enableExists,enableEnabled:log.enableEnabled,afterEnable:log.afterEnable?.tail?.slice(-600),calls:log.calls,error:log.error},null,1));
await browser.close();
