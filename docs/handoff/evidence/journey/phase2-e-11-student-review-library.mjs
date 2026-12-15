import {launch,newPage,loginE,dump,shot,save,events,BASE,body,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student-review');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-11.json',log);};
async function gotoTab(tab){
 await page.goto(BASE+'/category/01a26c13-44c5-7a32-bd7e-622fee7020d1?subject=01a26c13-5cd9-72de-a847-0c2cd48fc72e',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3400);
 const open=page.locator('button,a').filter({hasText:/فتح محتوى المسار/}).first();
 if(await open.count()){ await open.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
 const btn=page.locator('button').filter({hasText:new RegExp('^'+tab+'$')}).first();
 if(await btn.count()){ await btn.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
}
try{
 await loginE(page,'<redacted-email>');
 await gotoTab('المكتبة');
 const dl=page.locator('button,a').filter({hasText:/تحميل \/ فتح/}).first();
 log.dlCount=await dl.count();
 if(await dl.count()){
   const [popup]=await Promise.all([page.waitForEvent('popup',{timeout:6000}).catch(()=>null),dl.evaluate(e=>e.click())]);
   await page.waitForTimeout(3000);
   log.libraryOpen={popupUrl:popup?popup.url():null,url:page.url(),tail:(await body(page)).slice(-900)};
   console.log('libraryOpen',JSON.stringify(log.libraryOpen));
   await shot(page,'phase2-e-11-library-open'); flush();
 }
 // training history / review
 await gotoTab('التدريب');
 log.trainTab=(await body(page)).slice(-1800);
 console.log('trainTab',log.trainTab);
 const review=page.locator('button,a').filter({hasText:/مراجعة|النتيجة|السابقة/}).first();
 log.reviewBtn=await review.count()?await review.innerText():'none';
 if(await review.count()){ await review.evaluate(e=>e.click()); await page.waitForTimeout(3800);
   log.reviewPage={url:page.url(),tail:(await body(page)).slice(0,3000),buttons:(await dump(page)).buttons.slice(0,40)};
   console.log('reviewPage',log.reviewPage.tail);
   await shot(page,'phase2-e-11-train-review'); flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
