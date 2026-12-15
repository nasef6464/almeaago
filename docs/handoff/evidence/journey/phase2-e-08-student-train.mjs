import {launch,newPage,loginE,dump,shot,save,events,BASE,body,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student-train');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-08.json',log);};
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
 // foundation topic detail
 await gotoTab('التأسيس');
 const startF=page.locator('button,a').filter({hasText:/ابدأ التأسيس/}).first();
 if(await startF.count()){ await startF.evaluate(e=>e.click()); await page.waitForTimeout(3600); }
 log.topicPage={url:page.url(),tail:(await body(page)).slice(0,3200),buttons:(await dump(page)).buttons.slice(0,45)};
 console.log('topicPage',log.topicPage.url,log.topicPage.tail);
 await shot(page,'phase2-e-08-student-topic'); flush();
 // training
 await gotoTab('التدريب');
 const startT=page.locator('button,a').filter({hasText:/ابدأ التدريب/}).first();
 await startT.evaluate(e=>e.click()); await page.waitForTimeout(4200);
 log.trainStart={url:page.url(),tail:(await body(page)).slice(0,3200),buttons:(await dump(page)).buttons.slice(0,45)};
 console.log('trainStart',log.trainStart.url,log.trainStart.tail);
 await shot(page,'phase2-e-08-train-start'); flush();
 // answer loop: pick first option each question, next/submit
 for(let i=0;i<8;i++){
   const b=await body(page);
   log['q'+i]=b.slice(0,1400);
   const opts=page.locator('button').filter({hasText:/^[أبجد]\s|^[A-D]\s/});
   // generic: clickable option cards containing known answers? click first radio-like
   const radios=page.locator('input[type=radio]');
   if(await radios.count()){ await radios.first().evaluate(e=>e.click()).catch(()=>{}); }
   else {
     const clicked=await page.evaluate(()=>{
       const els=[...document.querySelectorAll('button,[role=radio],label')].filter(e=>/^(أ|ب|ج|د|A|B|C|D)[\s\.\-:]/.test(e.innerText.trim()));
       if(els.length){els[0].click();return els[0].innerText.slice(0,60);} return null;
     });
     log['optClicked'+i]=clicked;
   }
   await page.waitForTimeout(1600);
   log['afterAnswer'+i]=(await body(page)).slice(0,1600);
   console.log('afterAnswer',i,log['afterAnswer'+i].slice(0,700));
   await shot(page,'phase2-e-08-train-q'+i); flush();
   const next=page.locator('button').filter({hasText:/التالي|السؤال التالي/}).first();
   const submit=page.locator('button').filter({hasText:/تسليم|إنهاء التدريب|عرض النتيجة/}).first();
   if(await next.count()&&await next.isEnabled().catch(()=>true)){ await next.evaluate(e=>e.click()); await page.waitForTimeout(2200); continue; }
   if(await submit.count()){ await submit.evaluate(e=>e.click()); await page.waitForTimeout(3400); break; }
   break;
 }
 log.trainEnd={url:page.url(),tail:(await body(page)).slice(0,3500),buttons:(await dump(page)).buttons.slice(0,45)};
 console.log('trainEnd',log.trainEnd.url,log.trainEnd.tail);
 await shot(page,'phase2-e-08-train-result'); flush();
 // confirm submit dialog if present
 const conf=page.locator('button').filter({hasText:/تأكيد التسليم|^تأكيد$|نعم/}).last();
 if(await conf.count()&&await conf.isVisible().catch(()=>false)){ await conf.evaluate(e=>e.click()); await page.waitForTimeout(3800);
   log.trainResult={url:page.url(),tail:(await body(page)).slice(0,3500),buttons:(await dump(page)).buttons.slice(0,45)};
   console.log('trainResult',log.trainResult.tail);
   await shot(page,'phase2-e-08-train-result2'); flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
