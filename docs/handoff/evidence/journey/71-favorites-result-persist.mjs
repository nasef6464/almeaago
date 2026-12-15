import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={};
{
 const {ctx,page}=await newPage(browser,'student-favorites2');
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/dashboard?tab=favorites',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3000);
 const selects=page.locator('select');
 console.log('selects',await selects.count());
 for(let i=0;i<await selects.count();i++){ console.log(i,await selects.nth(i).getAttribute('aria-label'),await selects.nth(i).locator('option').allInnerTexts()); }
 await selects.nth(1).selectOption({label:'مسار SAMAR-TEST المعدّل'}).catch(e=>console.log('sel err',String(e).slice(0,150)));
 await page.waitForTimeout(3000);
 let body=await page.locator('body').innerText();
 log.favorites={hasQ1:body.includes('سؤال SAMAR-TEST الأول'),tail:body.slice(-2200),buttons:(await dump(page)).buttons};
 console.log('favorites',JSON.stringify(log.favorites));
 await shot(page,'student-favorites-samar');
 // quizzes history
 await page.locator('a[href="/dashboard?tab=quizzes"]').first().click();
 await page.waitForTimeout(3000);
 body=await page.locator('body').innerText();
 log.quizzes={tail:body.slice(-2200),buttons:(await dump(page)).buttons};
 console.log('quizzes',JSON.stringify(log.quizzes));
 await shot(page,'student-quizzes-history');
 await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('71-favorites.json',log);
await browser.close();
