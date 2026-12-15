import {launch,newPage,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={};
// mock exams path
{
 const {ctx,page}=await newPage(browser,'public-mock');
 await page.goto(BASE+'/mock-exams',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2600);
 const links=page.locator('a,button').filter({hasText:/فتح المحاكيات/});
 console.log('open mock links',await links.count());
 if(await links.count()>=3){ await links.nth(2).click(); await page.waitForTimeout(3000); }
 const body=await page.locator('body').innerText();
 log.mockPath={url:page.url(),hasMock:body.includes('محاكي SAMAR-TEST'),body:body.slice(0,2200),buttons:(await dump(page)).buttons};
 console.log('mockPath',JSON.stringify(log.mockPath));
 await shot(page,'public-mock-path');
 await ctx.close();
}
// search fresh
{
 const {ctx,page}=await newPage(browser,'public-search');
 await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2400);
 await page.getByRole('button',{name:/فتح البحث/}).first().click();
 await page.waitForTimeout(1600);
 const d=await dump(page);
 log.search={inputs:d.inputs,buttons:d.buttons.slice(0,20),body:(await page.locator('body').innerText()).slice(0,1500)};
 console.log('search inputs',JSON.stringify(d.inputs));
 const input=page.locator('input:visible').first();
 if(await input.count()){ await input.fill('SAMAR-TEST'); await page.waitForTimeout(2600);
   const body=await page.locator('body').innerText();
   log.searchResults={hasSamar:body.includes('SAMAR-TEST'),body:body.slice(0,2500)};
   console.log('searchResults',JSON.stringify(log.searchResults));
   await shot(page,'public-search-samar');
 }
 await ctx.close();
}
// packages public? home scroll text search for باقة
{
 const {ctx,page}=await newPage(browser,'public-pkg');
 await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2600);
 const body=await page.locator('body').innerText();
 log.homePackages={hasPkgSection:body.includes('باقات'),hasSamarPkg:body.includes('باقة SAMAR-TEST'),excerpt:body.slice(body.indexOf('باقات')-100,body.indexOf('باقات')+800)};
 console.log('homePackages',JSON.stringify(log.homePackages));
 await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('58-public2.json',log);
await browser.close();
