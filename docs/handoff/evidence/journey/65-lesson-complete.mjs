import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={calls:[]};
{
 const {ctx,page}=await newPage(browser,'student-lesson-complete');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/course/01a26b8d-3440-7d3b-beb5-9c836287146b?learn=1',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3200);
 let body=await page.locator('body').innerText();
 log.before=body.slice(0,900);
 const complete=page.locator('button').filter({hasText:/تحديد كمكتمل/}).first();
 if(await complete.count()){ await complete.click(); await page.waitForTimeout(3000); }
 body=await page.locator('body').innerText();
 log.afterComplete=body.slice(0,1200);
 console.log('afterComplete',log.afterComplete);
 await shot(page,'student-lesson-completed');
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200);
 body=await page.locator('body').innerText();
 log.afterReload=body.slice(0,1200);
 console.log('afterReload',log.afterReload);
 await ctx.close();
}
{
 const {ctx,page}=await newPage(browser,'student-lesson-relogin');
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/course/01a26b8d-3440-7d3b-beb5-9c836287146b?learn=1',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3200);
 const body=await page.locator('body').innerText();
 log.afterRelogin=body.slice(0,1200);
 console.log('afterRelogin',log.afterRelogin);
 await shot(page,'student-lesson-relogin');
 await ctx.close();
}
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('65-lesson-complete.json',log);
await browser.close();
