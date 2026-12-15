import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-placement');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2000);
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(6000);
 await page.locator('input[placeholder*="بحث"]').first().fill('LC3-RESUME-1'); await page.waitForTimeout(3000);
 log.list=(await page.locator('body').innerText()).slice(-900);
 log.buttons=(await dump(page)).buttons;
 const vis=page.locator('button').filter({hasText:/أماكن الظهور/}).first();
 log.visExists=await vis.count()>0;
 if(await vis.count()){ await vis.click(); await page.waitForTimeout(4000);
   log.panel={body:(await page.locator('body').innerText()).slice(-1500),inputs:(await dump(page)).inputs,buttons:(await dump(page)).buttons};
   await shot(page,'phase1-c-24-placement-panel');
   try{ await page.getByLabel('مكان الظهور').selectOption({label:'الاختبارات'}); }catch(e){ log.selErr=String(e).slice(0,200); }
   const cb=page.locator('input[type=checkbox]').first();
   if(await cb.count()&&!(await cb.isChecked().catch(()=>true))) await cb.check().catch(()=>{});
   const add=page.locator('button').filter({hasText:/إضافة مكان الظهور/}).first();
   if(await add.count()){ await add.click(); await page.waitForTimeout(4500); log.afterAdd=(await page.locator('body').innerText()).slice(-1500); await shot(page,'phase1-c-24-placement-added'); }
 }
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-24-lc3-placement.json',log);
console.log(JSON.stringify({list:log.list,vis:log.visExists,panel:log.panel?.body?.slice(-700),afterAdd:log.afterAdd?.slice(-700),calls:log.calls,error:log.error},null,1));
await browser.close();
