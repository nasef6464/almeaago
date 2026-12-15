import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-bank-assign');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04i.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 for(const code of ['P3-Q1','P3-Q2','P3-Q3','P3-Q4']){
   await page.getByLabel('بحث بنك الأسئلة').fill(code); await page.waitForTimeout(2600);
   const row=page.locator('tr').filter({hasText:code}).first();
   await row.locator('button').filter({hasText:/فتح وتفاصيل/}).first().evaluate(e=>e.click());
   await page.waitForTimeout(2600);
   if(code==='P3-Q1'){ const d=await dump(page); log.detail={buttons:d.buttons,tail:(await body(page)).slice(-3200)};
     console.log('detail tail',log.detail.tail); await shot(page,'phase2-e-04-q-detail'); }
   const bankLbl=page.locator('label').filter({hasText:'بنك P3'}).last();
   log[code+' bankLabelCount']=await bankLbl.count();
   if(await bankLbl.count()){
     const cb=bankLbl.locator('input[type=checkbox]');
     const checked=await cb.isChecked().catch(()=>null);
     log[code+' checkedBefore']=checked;
     if(!checked) await bankLbl.evaluate(e=>e.click());
     await page.waitForTimeout(600);
   }
   const saveBtn=page.getByRole('button',{name:'حفظ بنوك السؤال',exact:true});
   if(await saveBtn.count()){ await saveBtn.evaluate(e=>e.click()); await page.waitForTimeout(2800); }
   console.log(code,'bank assign done');
   await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3400);
   flush();
 }
 await shot(page,'phase2-e-04-bank-assigned');
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
