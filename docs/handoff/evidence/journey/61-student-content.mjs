import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-content');
const log={};
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
// mock tab
await page.locator('a[href="/dashboard?tab=mock-exams"]').first().click();
await page.waitForTimeout(2800);
let body=await page.locator('body').innerText();
log.mockTab={hasMock:body.includes('محاكي SAMAR-TEST'),tail:body.slice(-1800),buttons:(await dump(page)).buttons};
console.log('mockTab',JSON.stringify(log.mockTab));
await shot(page,'student-mock-after-enroll');
// path category via nav link
const pathLink=page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first();
await pathLink.click(); await page.waitForTimeout(3000);
body=await page.locator('body').innerText();
log.category={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons,links:(await dump(page)).links.slice(0,30)};
console.log('category',JSON.stringify(log.category));
await shot(page,'student-category-samar');
log.events=events.filter(e=>e.type!=='reqfailed');
save('61-student-content.json',log);
await browser.close();
