import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-train-pub');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-05g-mock-publish.json',log);};
async function openCode(code){
 await page.evaluate((code)=>{const els=[...document.querySelectorAll('button')].filter(b=>/فتح \/ تعديل/.test(b.innerText));
  for(const b of els){let p=b;for(let i=0;i<6&&p;i++){if(p.innerText&&p.innerText.includes(code)&&p.innerText.length<700){b.scrollIntoView({block:'center'});b.click();return;}p=p.parentElement;}}},code);
 await page.waitForTimeout(3200);
}
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/assessments',3400);
 await openCode('P3-MOCK-1');
 const backD=page.locator('button').filter({hasText:/إعادة للمسودة/}).first();
 if(await backD.count()){ await backD.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
 if((await body(page)).includes('الاختبارات المعروضة')) await openCode('P3-MOCK-1');
 await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).evaluate(e=>e.click());
 await page.waitForTimeout(3800);
 log.afterSave=(await body(page)).slice(-600); flush();
 // workflow: reopen if list
 if((await body(page)).includes('الاختبارات المعروضة')) await openCode('P3-MOCK-1');
 for(const label of ['إرسال للمراجعة','اعتماد','نشر الاختبار']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
   if(await btn.count()){ await btn.evaluate(e=>e.click()); await page.waitForTimeout(3400); console.log('did',label); }
   else console.log('no',label);
   if((await body(page)).includes('الاختبارات المعروضة')) await openCode('P3-MOCK-1');
   flush();
 }
 await shot(page,'phase2-e-05-mock-published');
 const back=page.locator('button').filter({hasText:/العودة لمركز الاختبارات/}).first();
 if(await back.count()){ await back.evaluate(e=>e.click()); await page.waitForTimeout(3000); }
 const bb=await body(page); const idx=bb.indexOf('P3-MOCK-1');
 log.listState=bb.slice(Math.max(0,idx-200),idx+250);
 console.log('listState',log.listState); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
