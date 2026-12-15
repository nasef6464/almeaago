import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-subject');
const log={};
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
await page.locator('a[href="/category/01a26b80-c874-742b-aede-a75fbf4ef9da"]').first().click();
await page.waitForTimeout(2800);
// packages tab
const pkgLink=page.locator('a[href*="tab=packages"]').first();
if(await pkgLink.count()){ await pkgLink.click(); await page.waitForTimeout(3000);
  let body=await page.locator('body').innerText();
  log.packages={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons};
  console.log('packages',JSON.stringify(log.packages));
  await shot(page,'student-packages');
}
// back to category, subject button
await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(2800);
const subj=page.locator('button').filter({hasText:/مادة SAMAR-TEST/}).first();
if(await subj.count()){ await subj.click(); await page.waitForTimeout(3200); }
let body=await page.locator('body').innerText();
log.subject={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons,links:(await dump(page)).links.slice(0,25)};
console.log('subject',JSON.stringify(log.subject));
await shot(page,'student-subject-page');
log.events=events.filter(e=>e.type!=='reqfailed');
save('62-subject-packages.json',log);
await browser.close();
