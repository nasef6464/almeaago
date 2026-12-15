import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student');
const log={steps:[],calls:[],tabs:{}}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-07.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await page.waitForTimeout(2000);
 log.afterLogin={url:page.url(),tail:(await body(page)).slice(0,900)};
 // natural: home menu P3 path
 await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3600);
 const link=page.locator('a').filter({hasText:/مسار P3/}).first();
 log.pathLinkCount=await link.count();
 if(await link.count()){ await link.evaluate(e=>e.click()); await page.waitForTimeout(3600); }
 log.pathPage={url:page.url(),tail:(await body(page)).slice(0,2200),buttons:(await dump(page)).buttons.slice(0,40)};
 console.log('pathPage',log.pathPage.url,log.pathPage.tail);
 await shot(page,'phase2-e-07-student-path'); flush();
 // enroll in path if button
 const enroll=page.locator('button').filter({hasText:/تسجيل|التحاق|اشترك|ابدأ/}).first();
 log.enrollBtn=await enroll.count()?await enroll.innerText():'none';
 if(await enroll.count()){ await enroll.evaluate(e=>e.click()); await page.waitForTimeout(3000);
   log.afterEnrollClick={url:page.url(),tail:(await body(page)).slice(-1800),buttons:(await dump(page)).buttons.slice(0,40)};
   console.log('afterEnroll',log.afterEnrollClick.tail);
   await shot(page,'phase2-e-07-student-enroll'); flush();
 }
 // subject page via URL (ids from DB read) if not there
 if(!(await body(page)).includes('مادة P3')||!page.url().includes('category')){
   await page.goto(BASE+'/category/01a26c13-44c5-7a32-bd7e-622fee7020d1?subject=01a26c13-5cd9-72de-a847-0c2cd48fc72e',{waitUntil:'domcontentloaded'});
   await page.waitForTimeout(3800);
 }
 log.subjectPage={url:page.url(),tail:(await body(page)).slice(0,2500),buttons:(await dump(page)).buttons.slice(0,50)};
 console.log('subject',log.subjectPage.url,log.subjectPage.tail);
 await shot(page,'phase2-e-07-student-subject'); flush();
 for(const tab of ['التأسيس','التدريب','الاختبارات','المكتبة','الدورات']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+tab+'$')}).first();
   if(await btn.count()){ await btn.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
   const b=await body(page);
   log.tabs[tab]={url:page.url(),hasP3:b.includes('P3'),main:b.slice(b.indexOf('حالة الوصول')>=0?b.indexOf('حالة الوصول'):0).slice(0,2400),buttons:(await dump(page)).buttons.slice(0,35)};
   console.log('TAB',tab,'hasP3',log.tabs[tab].hasP3,JSON.stringify(log.tabs[tab].main.slice(0,700)));
   await shot(page,'phase2-e-07-student-tab-'+tab);
   flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
