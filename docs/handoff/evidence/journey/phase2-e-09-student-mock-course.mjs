import {launch,newPage,loginE,dump,shot,save,events,BASE,body,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student-mock');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-09.json',log);};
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
 // topic sub-tabs
 await gotoTab('التأسيس');
 const startF=page.locator('button,a').filter({hasText:/ابدأ التأسيس/}).first();
 if(await startF.count()){ await startF.evaluate(e=>e.click()); await page.waitForTimeout(3400); }
 for(const t of ['التدريبات القصيرة','ملف الدعم']){
   const b=page.locator('button').filter({hasText:new RegExp('^'+t+'$')}).first();
   if(await b.count()){ await b.evaluate(e=>e.click()); await page.waitForTimeout(2600); }
   log['topic_'+t]=(await body(page)).slice(-1400);
   console.log('topic tab',t,log['topic_'+t]);
   await shot(page,'phase2-e-09-topic-'+t); flush();
 }
 // mock
 await gotoTab('الاختبارات');
 const startM=page.locator('button,a').filter({hasText:/ابدأ الاختبار/}).first();
 await startM.evaluate(e=>e.click()); await page.waitForTimeout(4600);
 log.mockStart={url:page.url(),tail:(await body(page)).slice(0,3200),buttons:(await dump(page)).buttons.slice(0,45)};
 console.log('mockStart',log.mockStart.url,log.mockStart.tail);
 await shot(page,'phase2-e-09-mock-start'); flush();
 for(let i=0;i<10;i++){
   const b=await body(page);
   log['mq'+i]=b.slice(0,1300);
   const clicked=await page.evaluate(()=>{
     const els=[...document.querySelectorAll('button,[role=radio],label')].filter(e=>/^(أ|ب|ج|د|A|B|C|D)[\s\.\-:]/.test(e.innerText.trim())||/^(صح|خطأ)$/.test(e.innerText.trim()));
     if(els.length){els[Math.min(1,els.length-1)].click();return els[Math.min(1,els.length-1)].innerText.slice(0,60);} return null;
   });
   log['mopt'+i]=clicked;
   await page.waitForTimeout(1500);
   const next=page.locator('button').filter({hasText:/التالي|القسم التالي|إنهاء القسم/}).first();
   const submit=page.locator('button').filter({hasText:/تسليم الاختبار|إنهاء الاختبار/}).first();
   console.log('mq',i,'clicked',clicked,'next',await next.count(),'submit',await submit.count());
   await shot(page,'phase2-e-09-mock-q'+i); flush();
   if(await next.count()&&await next.isEnabled().catch(()=>true)){ await next.evaluate(e=>e.click()); await page.waitForTimeout(2600);
     const conf=page.locator('button').filter({hasText:/تأكيد|الانتقال للقسم/}).last();
     if(await conf.count()&&await conf.isVisible().catch(()=>false)){ await conf.evaluate(e=>e.click()); await page.waitForTimeout(3000); }
     continue; }
   if(await submit.count()){ await submit.evaluate(e=>e.click()); await page.waitForTimeout(3400); break; }
   break;
 }
 let conf=page.locator('button').filter({hasText:/تأكيد التسليم|^تأكيد$|نعم/}).last();
 if(await conf.count()&&await conf.isVisible().catch(()=>false)){ await conf.evaluate(e=>e.click()); await page.waitForTimeout(4200); }
 log.mockEnd={url:page.url(),tail:(await body(page)).slice(0,3500),buttons:(await dump(page)).buttons.slice(0,45)};
 console.log('mockEnd',log.mockEnd.url,log.mockEnd.tail);
 await shot(page,'phase2-e-09-mock-result'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
