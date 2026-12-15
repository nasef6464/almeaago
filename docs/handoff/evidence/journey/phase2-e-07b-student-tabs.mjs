import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student-tabs');
const log={steps:[],calls:[],tabs:{}}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-07b.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await page.goto(BASE+'/category/01a26c13-44c5-7a32-bd7e-622fee7020d1?subject=01a26c13-5cd9-72de-a847-0c2cd48fc72e',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3800);
 log.landing={url:page.url(),buttons:(await dump(page)).buttons.slice(0,45)};
 console.log('landing buttons',JSON.stringify(log.landing.buttons));
 const open=page.locator('button,a').filter({hasText:/فتح محتوى المسار/}).first();
 if(await open.count()){ await open.evaluate(e=>e.click()); await page.waitForTimeout(3800); }
 log.afterOpen={url:page.url(),tail:(await body(page)).slice(0,3000),buttons:(await dump(page)).buttons.slice(0,50)};
 console.log('afterOpen',log.afterOpen.url,log.afterOpen.tail);
 await shot(page,'phase2-e-07-student-workspace'); flush();
 for(const tab of ['التأسيس','التدريب','الاختبارات','المكتبة','الدورات']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+tab+'$')}).first();
   if(await btn.count()){ await btn.evaluate(e=>e.click()); await page.waitForTimeout(3400); }
   const b=await body(page);
   const main=b.slice(Math.max(0,b.indexOf('مادة P3')));
   log.tabs[tab]={url:page.url(),main:main.slice(0,2600),buttons:(await dump(page)).buttons.slice(0,40)};
   console.log('TAB',tab,JSON.stringify(main.slice(0,900)));
   await shot(page,'phase2-e-07-student-tab-'+tab);
   flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
