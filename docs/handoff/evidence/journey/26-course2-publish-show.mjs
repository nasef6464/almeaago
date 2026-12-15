import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={calls:[]};
// admin publish
{
 const {ctx,page}=await newPage(browser,'admin-publish');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/content"]').first().click();
 await page.waitForTimeout(2400);
 const pub=page.getByRole('button',{name:'نشر',exact:true}).first();
 if(await pub.count()){ await pub.click(); await page.waitForTimeout(2800); }
 let body=await page.locator('body').innerText();
 log.afterPublish=body.slice(body.indexOf('دورة SAMAR-TEST الثانية')-20,body.indexOf('دورة SAMAR-TEST الثانية')+500);
 console.log('afterPublish',log.afterPublish);
 await shot(page,'admin-course2-published');
 await ctx.close();
}
// public
{
 const {ctx,page}=await newPage(browser,'public-course2');
 await page.goto(BASE+'/courses',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2600);
 const body=await page.locator('body').innerText();
 log.publicCourses={hasCourse2:body.includes('دورة SAMAR-TEST الثانية'),hasCourse1:body.includes('دورة SAMAR-TEST\n')||body.includes('دورة SAMAR-TEST '),body:body.slice(0,1500)};
 console.log('public',JSON.stringify(log.publicCourses));
 await shot(page,'public-courses-after-publish');
 await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('26-publish.json',log);
await browser.close();
