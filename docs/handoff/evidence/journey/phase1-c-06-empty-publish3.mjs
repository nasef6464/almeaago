import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-empty-publish3');
const log={actions:[],calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-2000);
async function openLC3(){
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click().catch(()=>{}); await page.waitForTimeout(3000);
 const search=page.locator('input[placeholder*="بحث"]').first();
 log.searchExists=await search.count()>0;
 if(await search.count()){ await search.fill('LC3-EMPTY-1'); await page.waitForTimeout(2000); }
 log.listFiltered=await tail();
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
 log.openButtons=(await dump(page)).buttons;
}
try{
 await login(page,'<redacted-email>');
 await openLC3();
 await shot(page,'phase1-c-06-open');
 // if اعتماد present (draft), click it (empty approve again) - record
 let btn=page.locator('button').filter({hasText:/^اعتماد$/}).first();
 if(await btn.count()){ log.actions.push('approve-click'); await btn.click(); await page.waitForTimeout(3500); log.afterApprove=await tail(); await openLC3(); }
 // go to publish tab
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(2000); }
 log.publishTab={buttons:(await dump(page)).buttons,tail:await tail()};
 await shot(page,'phase1-c-06-publish-tab');
 // settings tab too
 const tab2=page.locator('button').filter({hasText:/^الإعدادات$/}).first();
 if(await tab2.count()){ await tab2.click(); await page.waitForTimeout(1500); }
 log.settingsTab={buttons:(await dump(page)).buttons,tail:await tail()};
 const pub=page.locator('button').filter({hasText:/نشر/}).first();
 log.pubButton={exists:await pub.count()>0,text:await pub.innerText().catch(()=>null),enabled:await pub.isEnabled().catch(()=>null)};
 if(await pub.count()){ await pub.click().catch(e=>log.pubErr=String(e).slice(0,200)); await page.waitForTimeout(4000); log.afterPublish={tail:await tail(),buttons:(await dump(page)).buttons,url:page.url()}; await shot(page,'phase1-c-06-after-publish'); }
}catch(e){ log.error=String(e).slice(0,900); await shot(page,'phase1-c-06-error'); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-06-empty-publish3.json',log);
console.log(JSON.stringify({search:log.searchExists,list:log.listFiltered?.slice(-500),openButtons:log.openButtons,actions:log.actions,publishButtons:log.publishTab?.buttons,publishTail:log.publishTab?.tail?.slice(-700),settingsButtons:log.settingsTab?.buttons,pub:log.pubButton,afterPublish:log.afterPublish?.tail?.slice(-700),calls:log.calls,error:log.error},null,1));
await browser.close();
