import {launch,newPage,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'public-course3');
const log={};
await page.goto(BASE+'/courses',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
let body=await page.locator('body').innerText();
log.courses={has3:body.includes('الثالثة'),has2:body.includes('الثانية'),body:body.slice(0,1800)};
console.log(JSON.stringify(log.courses));
await shot(page,'public-courses-course3');
// click course card/link
const link=page.locator('a').filter({hasText:'الثالثة'}).first();
log.linkCount=await link.count();
if(await link.count()){ await link.click(); await page.waitForTimeout(2800);
  body=await page.locator('body').innerText();
  log.detail={url:page.url(),body:body.slice(0,2200),buttons:(await dump(page)).buttons};
  console.log('detail',JSON.stringify(log.detail));
  await shot(page,'public-course3-detail');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('29-public-course3.json',log);
await browser.close();
