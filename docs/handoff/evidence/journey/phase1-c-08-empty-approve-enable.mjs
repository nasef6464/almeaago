import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-empty-approve');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1600);
async function openLC3(){
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click().catch(()=>{}); await page.waitForTimeout(3000);
 const s=page.locator('input[placeholder*="بحث"]').first(); if(await s.count()){ await s.fill('LC3-EMPTY-1'); await page.waitForTimeout(1800); }
 log['list_'+Date.now()]=await tail();
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
}
try{
 await login(page,'<redacted-email>');
 await openLC3();
 log.openButtons=(await dump(page)).buttons;
 const ap=page.locator('button').filter({hasText:/^اعتماد$/}).first();
 log.approveExists=await ap.count()>0;
 if(await ap.count()){ await ap.click(); await page.waitForTimeout(4000); log.afterApprove=await tail(); await shot(page,'phase1-c-08-after-approve-empty'); }
 await openLC3();
 log.reopenButtons=(await dump(page)).buttons;
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(2000); }
 log.publishTab={buttons:(await dump(page)).buttons,tail:await tail()};
 const en=page.locator('button').filter({hasText:/^إتاحة الاختبار$/}).first();
 log.enable={exists:await en.count()>0,enabled:await en.isEnabled().catch(()=>null)};
 if(await en.count() && log.enable.enabled){ await en.click(); await page.waitForTimeout(4500); log.afterEnable={tail:await tail(),buttons:(await dump(page)).buttons}; await shot(page,'phase1-c-08-after-enable-empty'); }
 // also look for publish-type buttons anywhere
 log.publishLike=(await dump(page)).buttons.filter(b=>/نشر|إتاحة|اعتماد/.test(b));
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-08-empty-approve-enable.json',log);
console.log(JSON.stringify({open:log.openButtons,approve:log.approveExists,afterApprove:log.afterApprove?.slice(-400),reopen:log.reopenButtons,publishTail:log.publishTab?.tail?.slice(-600),enable:log.enable,afterEnable:log.afterEnable?.tail?.slice(-600),publishLike:log.publishLike,calls:log.calls,error:log.error},null,1));
await browser.close();
