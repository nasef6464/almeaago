import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-course-review');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2200);
let body=await page.locator('body').innerText();
if(body.includes('إرسال للمراجعة')){
  await page.getByRole('button',{name:'إرسال للمراجعة',exact:true}).first().click();
  await page.waitForTimeout(2500);
  body=await page.locator('body').innerText();
  log.afterSend=body.slice(body.indexOf('دورة SAMAR-TEST')-20,body.indexOf('دورة SAMAR-TEST')+400);
  console.log('afterSend',log.afterSend);
}
await shot(page,'admin-course-sent-review');
// review tab approve
await page.locator('a[href="/admin-dashboard/content?tab=review"]').first().click();
await page.waitForTimeout(2400);
body=await page.locator('body').innerText();
log.reviewList=body.slice(-1400);
console.log('reviewList',log.reviewList);
const approve=page.getByRole('button',{name:/اعتماد/}).first();
log.approveCount=await approve.count();
if(await approve.count()){ await approve.click(); await page.waitForTimeout(2500);
  body=await page.locator('body').innerText(); log.afterApprove=body.slice(-1000); console.log('afterApprove',log.afterApprove);
}
await shot(page,'admin-course-approved');
// back to courses list, look for publish
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2400);
body=await page.locator('body').innerText();
log.coursesAfter=body.slice(body.indexOf('دورة SAMAR-TEST')-20,body.indexOf('دورة SAMAR-TEST')+500);
console.log('coursesAfter',log.coursesAfter);
const d=await dump(page); log.buttons=d.buttons;
console.log('buttons',JSON.stringify(d.buttons));
log.events=events.filter(e=>e.type!=='reqfailed');
save('20-course-review.json',log);
await browser.close();
