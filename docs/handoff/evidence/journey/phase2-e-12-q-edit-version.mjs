import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-edit');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-12.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q1'); await page.waitForTimeout(2800);
 const row=page.locator('tr').filter({hasText:'P3-Q1'}).first();
 await row.locator('button').filter({hasText:/فتح وتفاصيل/}).first().evaluate(e=>e.click());
 await page.waitForTimeout(3000);
 let d=await dump(page);
 log.detail={buttons:d.buttons,tail:(await body(page)).slice(-2600)};
 console.log('detail buttons',JSON.stringify(d.buttons.filter(b=>/تعديل|إصدار|حفظ|رفض|أرشفة|مراجعة/.test(b))));
 await shot(page,'phase2-e-12-q1-detail'); flush();
 const edit=page.getByRole('button',{name:/تعديل طريقة عرض السؤال/}).first();
 if(await edit.count()){ await edit.evaluate(e=>e.click()); await page.waitForTimeout(2800);
   d=await dump(page);
   log.editForm={buttons:d.buttons,inputs:d.inputs.slice(-25),tail:(await body(page)).slice(-3000)};
   console.log('edit buttons',JSON.stringify(d.buttons.slice(-25)));
   console.log('edit tail',log.editForm.tail);
   await shot(page,'phase2-e-12-q1-edit-form'); flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
