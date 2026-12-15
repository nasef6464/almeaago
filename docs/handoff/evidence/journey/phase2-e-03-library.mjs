import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-library');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-03.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content?tab=library',3600);
 // sections manager
 await page.getByRole('button',{name:/إدارة أقسام المكتبة/}).click(); await page.waitForTimeout(2000);
 let d=await dump(page);
 log.sections={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-2500)};
 console.log('sections buttons',JSON.stringify(d.buttons)); console.log('sections tail',log.sections.tail);
 await shot(page,'phase2-e-03-library-sections'); flush();
 await closeModal(page);
 // add item form
 await page.getByRole('button',{name:/إضافة للمكتبة/}).click(); await page.waitForTimeout(2000);
 d=await dump(page);
 log.itemForm={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3500),fileInputs:await page.locator('input[type=file]').count()};
 console.log('item inputs',JSON.stringify(d.inputs)); console.log('item tail',log.itemForm.tail);
 await shot(page,'phase2-e-03-library-form'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
