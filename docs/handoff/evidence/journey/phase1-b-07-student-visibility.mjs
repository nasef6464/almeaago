import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={steps:{}};
const PATH='/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515';
{ const {ctx,page}=await newPage(browser,'student-vis2');
  try{
   await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
   await page.goto(BASE+PATH,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
   const tabs=page.locator('button').filter({hasText:/^الاختبارات$/});
   log.steps.tabCount=await tabs.count();
   await tabs.first().click(); await page.waitForTimeout(4000);
   const b=await page.locator('body').innerText();
   log.steps.testsTab={hasLC2:b.includes('LC2'),hasSAMAR:b.includes('SAMAR-TEST العادي'),body:b.slice(b.indexOf('الدورات\nالتأسيس'),b.indexOf('الدورات\nالتأسيس')+2000),buttons:(await dump(page)).buttons};
   await shot(page,'phase1-b-32-student-tests-tab');
  }catch(e){ log.steps.error=String(e).slice(0,500); }
  await ctx.close();
}
{ const {ctx,page}=await newPage(browser,'admin-schools-assign');
  try{
   await login(page,'<redacted-email>');
   await page.goto(BASE+'/admin-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
   const link=page.locator('a,button').filter({hasText:/تشغيل المدارس/}).first();
   if(await link.count()) await link.click(); await page.waitForTimeout(3500);
   log.steps.schools={url:page.url(),buttons:(await dump(page)).buttons,tail:(await page.locator('body').innerText()).slice(-3000)};
   await shot(page,'phase1-b-33-admin-schools');
  }catch(e){ log.steps.schoolsError=String(e).slice(0,500); }
  await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-07-student-visibility.json',log);
console.log(JSON.stringify(log.steps,null,1).slice(0,7000));
await browser.close();
