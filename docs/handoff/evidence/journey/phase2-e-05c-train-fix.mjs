import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-train-fix');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-05c.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/assessments',3400);
 await page.evaluate(()=>{const els=[...document.querySelectorAll('button')].filter(b=>/فتح \/ تعديل/.test(b.innerText));
  for(const b of els){let p=b;for(let i=0;i<6&&p;i++){if(p.innerText&&p.innerText.includes('P3-TRAIN-1')&&p.innerText.length<700){b.click();return;}p=p.parentElement;}}});
 await page.waitForTimeout(3000);
 // back to draft if needed
 const back=page.locator('button').filter({hasText:/إعادة للمسودة/}).first();
 if(await back.count()){ await back.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
 let d=await dump(page); log.afterBack={buttons:d.buttons.slice(0,20),tail:(await body(page)).slice(-800)};
 console.log('afterBack',JSON.stringify(log.afterBack.buttons));
 // reopen if list
 if((await body(page)).includes('الاختبارات المعروضة')){
   await page.evaluate(()=>{const els=[...document.querySelectorAll('button')].filter(b=>/فتح \/ تعديل/.test(b.innerText));
    for(const b of els){let p=b;for(let i=0;i<6&&p;i++){if(p.innerText&&p.innerText.includes('P3-TRAIN-1')&&p.innerText.length<700){b.click();return;}p=p.parentElement;}}});
   await page.waitForTimeout(3000);
 }
 await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click().catch(()=>{}); await page.waitForTimeout(1800);
 await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click().catch(()=>{}); await page.waitForTimeout(2800);
 d=await dump(page);
 log.step3={buttons:d.buttons,tail:(await body(page)).slice(-3500)};
 console.log('step3 buttons',JSON.stringify(d.buttons)); console.log('step3 tail',log.step3.tail);
 await shot(page,'phase2-e-05-train-questions-list'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
