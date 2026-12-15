import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-approve');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content?tab=lessons"]').first().click();
await page.waitForTimeout(2200);
const approve=page.getByRole('button',{name:'اعتماد',exact:true}).first();
log.approveCount=await approve.count();
if(await approve.count()){ await approve.click(); await page.waitForTimeout(1500);
  // confirm dialog if any
  const d=await dump(page); log.afterApproveClick={buttons:d.buttons.slice(-15),tail:(await page.locator('body').innerText()).slice(-800)};
  console.log('after approve click',log.afterApproveClick.tail);
  const confirm=page.getByRole('button',{name:/تأكيد|اعتماد|نعم/}).last();
  // only click if a dialog-like confirm exists beyond list buttons
  await page.waitForTimeout(1500);
}
let body=await page.locator('body').innerText();
log.lessonState=body.slice(body.indexOf('درس SAMAR-TEST')-50,body.indexOf('درس SAMAR-TEST')+300);
console.log('lessonState',log.lessonState);
await shot(page,'admin-lesson-approved');
// review tab
await page.locator('a[href="/admin-dashboard/content?tab=review"]').first().click();
await page.waitForTimeout(2200);
body=await page.locator('body').innerText();
log.reviewTab=body.slice(-1200);
console.log('review tail',log.reviewTab);
// foundation topic
await page.locator('a[href="/admin-dashboard/content?tab=foundation"]').first().click();
await page.waitForTimeout(2200);
body=await page.locator('body').innerText();
log.foundationList=body.slice(-1000);
console.log('foundation tail',log.foundationList);
await page.getByRole('button',{name:/إضافة موضوع/}).first().click();
await page.waitForTimeout(1200);
const d=await dump(page);
log.topicForm={inputs:d.inputs,buttons:d.buttons.slice(-25),tail:(await page.locator('body').innerText()).slice(-1800)};
console.log('topic inputs',JSON.stringify(d.inputs));
console.log('topic tail',log.topicForm.tail);
await shot(page,'admin-topic-form');
log.events=events.filter(e=>e.type!=='reqfailed');
save('16-approve-topic.json',log);
await browser.close();
