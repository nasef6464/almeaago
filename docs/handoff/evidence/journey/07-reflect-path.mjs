import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={};
// public visitor
{
 const {ctx,page}=await newPage(browser,'public-reflect');
 await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
 let body=await page.locator('body').innerText();
 log.publicHome={hasSamarPath:body.includes('SAMAR-TEST')};
 await shot(page,'public-home-after-path');
 // learning page
 const learn=page.locator('a[href="/learning"]').first();
 if(await learn.count()){ await learn.click(); await page.waitForTimeout(2500); }
 body=await page.locator('body').innerText();
 log.publicLearning={url:page.url(),hasSamarPath:body.includes('SAMAR-TEST'),headings:(await dump(page)).headings};
 await shot(page,'public-learning');
 await ctx.close();
}
// student
{
 const {ctx,page}=await newPage(browser,'student-reflect');
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1000);
 let body=await page.locator('body').innerText();
 log.studentDash={hasSamarPath:body.includes('SAMAR-TEST')};
 const paths=page.locator('a[href="/dashboard?tab=paths"]').first();
 if(await paths.count()){ await paths.click(); await page.waitForTimeout(2500); }
 body=await page.locator('body').innerText();
 log.studentPaths={url:page.url(),hasSamarPath:body.includes('SAMAR-TEST'),body:body.slice(0,1500)};
 await shot(page,'student-paths');
 await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('07-reflect.json',log);
console.log(JSON.stringify(log,null,2).slice(0,5000));
await browser.close();
