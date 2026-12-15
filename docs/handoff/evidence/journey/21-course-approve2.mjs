import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-course-approve2');
const log={responses:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET') log.responses.push({m:r.request().method(),s:r.status(),url:r.url()}); });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2400);
await page.getByRole('button',{name:'اعتماد',exact:true}).first().click();
await page.waitForTimeout(3000);
let body=await page.locator('body').innerText();
log.afterListApprove=body.slice(body.indexOf('دورة SAMAR-TEST')-20,body.indexOf('دورة SAMAR-TEST')+500);
console.log('afterListApprove',log.afterListApprove);
console.log('responses',JSON.stringify(log.responses));
await shot(page,'admin-course-approve-list');
// تجهيز للطالب
const prep=page.getByRole('button',{name:'تجهيز للطالب',exact:true}).first();
if(await prep.count()){ await prep.click(); await page.waitForTimeout(2500);
  const d=await dump(page); log.prep={buttons:d.buttons,tail:(await page.locator('body').innerText()).slice(-1800),url:d.url};
  console.log('prep tail',log.prep.tail); await shot(page,'admin-course-prep');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('21-approve2.json',log);
await browser.close();
