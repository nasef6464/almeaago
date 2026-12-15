import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-subject-tabs');
const log={tabs:{}};
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(3000);
for(const tab of ['التأسيس','التدريب','الاختبارات','المكتبة','الدورات']){
  const btn=page.locator('button').filter({hasText:new RegExp('^'+tab+'$')}).first();
  if(await btn.count()){ await btn.click(); await page.waitForTimeout(2800); }
  const body=await page.locator('body').innerText();
  const main=body.slice(body.indexOf('حالة الوصول'));
  log.tabs[tab]={url:page.url(),main:main.slice(0,2200),buttons:(await dump(page)).buttons.slice(0,25)};
  console.log('TAB',tab,JSON.stringify(main.slice(0,1200)));
  await shot(page,'student-subject-'+tab);
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('63-subject-tabs.json',log);
await browser.close();
