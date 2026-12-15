import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-plan');
const log={tabs:{}};
await login(page,'<redacted-email>');
await page.waitForTimeout(1500);
for(const [name,path] of [['school-tests','/dashboard?tab=school-tests'],['smart-path','/dashboard?tab=smart-path'],['plan','/dashboard?tab=plan'],['reports','/dashboard?tab=reports'],['sessions','/dashboard?tab=sessions']]){
  await page.locator(`a[href="${path}"]`).first().click();
  await page.waitForTimeout(3000);
  const body=await page.locator('body').innerText();
  log.tabs[name]={tail:body.slice(-2400),buttons:(await dump(page)).buttons.slice(0,20)};
  console.log('TAB',name,JSON.stringify(body.slice(-1400)));
  await shot(page,'student-after-'+name);
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('76-plan.json',log);
await browser.close();
