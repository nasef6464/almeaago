import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={calls:[]};
{
 const {ctx,page}=await newPage(browser,'student-training');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3000);
 await page.locator('button').filter({hasText:/^التأسيس$/}).first().click();
 await page.waitForTimeout(2600);
 await page.locator('button,a').filter({hasText:/ابدأ التأسيس/}).first().click();
 await page.waitForTimeout(3500);
 let body=await page.locator('body').innerText();
 log.foundation={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons};
 console.log('foundation',JSON.stringify(log.foundation));
 await shot(page,'student-foundation-start');
 await ctx.close();
}
{
 const {ctx,page}=await newPage(browser,'student-practice');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3000);
 await page.locator('button').filter({hasText:/^التدريب$/}).first().click();
 await page.waitForTimeout(2600);
 await page.locator('button,a').filter({hasText:/تدرب على هذه المهارة/}).first().click();
 await page.waitForTimeout(4000);
 let body=await page.locator('body').innerText();
 log.practice={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons};
 console.log('practice',JSON.stringify(log.practice));
 await shot(page,'student-practice-start');
 await ctx.close();
}
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('79-training.json',log);
await browser.close();
