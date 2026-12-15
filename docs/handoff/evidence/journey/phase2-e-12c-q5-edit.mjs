import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-edit-save');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-12c.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3800);
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q5'); await page.waitForTimeout(3000);
 const row0=page.locator('tr').filter({hasText:'P3-Q5'}).first();
 const rej=row0.getByRole('button',{name:'رفض',exact:true}).first();
 if(await rej.count()){ await rej.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
 log.afterReject=(await body(page)).slice(-800);
 const row=page.locator('tr').filter({hasText:'P3-Q5'}).first();
 await row.locator('button').filter({hasText:/فتح وتفاصيل/}).first().evaluate(e=>e.click());
 await page.waitForTimeout(3000);
 await page.getByRole('button',{name:/تعديل طريقة عرض السؤال/}).first().evaluate(e=>e.click());
 await page.waitForTimeout(2800);
 const d=await dump(page);
 log.editInputs=d.inputs;
 console.log('edit inputs',JSON.stringify(d.inputs.slice(-30)));
 // find textarea containing question text
 const tas=page.locator('textarea');
 for(let i=0;i<await tas.count();i++){
   const v=await tas.nth(i).inputValue().catch(()=>'');
   if(v.includes('سؤال P3 الأول')){ await tas.nth(i).fill('سؤال P3 الأول المعدّل: ما ناتج 3 + 4؟'); log.editedTextarea=i; break; }
 }
 await shot(page,'phase2-e-12-q5-edited');
 await page.getByRole('button',{name:'حفظ إصدار جديد',exact:true}).evaluate(e=>e.click());
 await page.waitForTimeout(3800);
 log.afterSave=(await body(page)).slice(-2000);
 console.log('afterSave',log.afterSave);
 await shot(page,'phase2-e-12-q5-v2'); flush();
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3800);
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q5'); await page.waitForTimeout(3000);
 const r2=page.locator('tr').filter({hasText:'P3-Q5'}).first();
 log.rowAfter=await r2.innerText().catch(()=>'no-row');
 console.log('rowAfter',log.rowAfter);
 flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
