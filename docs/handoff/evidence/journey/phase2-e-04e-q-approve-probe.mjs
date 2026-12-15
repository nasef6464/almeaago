import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-probe');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04e.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q1'); await page.waitForTimeout(5000); console.log('hasQ1',(await body(page)).includes('P3-Q1'),'tail',(await body(page)).slice(-700));
 const row=page.locator('tr').filter({hasText:'P3-Q1'}).first();
 await row.getByRole('button',{name:'اعتماد',exact:true}).click(); await page.waitForTimeout(2500);
 let d=await dump(page);
 log.afterApproveClick={buttons:d.buttons,tail:(await body(page)).slice(-2500)};
 console.log('buttons',JSON.stringify(d.buttons)); console.log('tail',log.afterApproveClick.tail);
 await shot(page,'phase2-e-04-approve-click'); flush();
}catch(e){ log.error=String(e).slice(0,500); console.log('ERR',log.error); flush(); }
await browser.close();
