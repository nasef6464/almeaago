import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-approve');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04b.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 // filter to P3 path
 await page.getByLabel('مسار فلتر الأسئلة').selectOption({label:'مسار P3 SAMAR-TEST'}).catch(()=>{});
 await page.waitForTimeout(2600);
 let d=await dump(page);
 log.list={buttons:d.buttons,tail:(await body(page)).slice(-3000)};
 console.log('list buttons',JSON.stringify(d.buttons)); console.log('list tail',log.list.tail);
 await shot(page,'phase2-e-04-questions-list'); flush();
 async function act(code,action){
   const search=page.getByLabel('بحث بنك الأسئلة');
   if(await search.count()){ await search.fill(code); await page.waitForTimeout(2200); }
   const row=page.locator('tr').filter({hasText:code}).first();
   log[code+' rowBefore']=await row.innerText().catch(()=>'no-tr');
   let btn=row.getByRole('button',{name:action,exact:true}).first();
   if(!(await btn.count())) btn=page.getByRole('button',{name:action,exact:true}).first();
   if(await btn.count()){ await btn.click(); await page.waitForTimeout(3000); }
   // confirm dialog?
   const conf=page.getByRole('button',{name:/تأكيد/}).last();
   if(await conf.count() && await conf.isVisible().catch(()=>false)){ await conf.click().catch(()=>{}); await page.waitForTimeout(2500); }
   const row2=page.locator('tr').filter({hasText:code}).first();
   log[code+' rowAfter']=await row2.innerText().catch(()=>'no-tr');
   console.log(code,action,'after',log[code+' rowAfter']);
   if(await search.count()){ await search.fill(''); await page.waitForTimeout(1500); }
   flush();
 }
 for(const c of ['P3-Q1','P3-Q2','P3-Q3','P3-Q4','P3-Q5','P3-Q7']) await act(c,'اعتماد');
 await act('P3-Q6','رفض');
 await shot(page,'phase2-e-04-questions-approved');
 // bank membership via detail for Q1..Q4
 for(const code of ['P3-Q1','P3-Q2','P3-Q3','P3-Q4']){
   const search=page.getByLabel('بحث بنك الأسئلة');
   if(await search.count()){ await search.fill(code); await page.waitForTimeout(2200); }
   const detail=page.locator('button').filter({hasText:/فتح وتفاصيل/}).first();
   if(await detail.count()){ await detail.click(); await page.waitForTimeout(2400); }
   const bankLbl=page.locator('label').filter({hasText:'بنك P3'}).last();
   log[code+' bankLabel']=await bankLbl.count();
   if(await bankLbl.count()){
     const cb=bankLbl.locator('input[type=checkbox]');
     const checked=await cb.isChecked().catch(()=>null);
     log[code+' bankCheckedBefore']=checked;
     if(!checked) await bankLbl.click().catch(()=>{});
     await page.waitForTimeout(600);
   }
   const saveBtn=page.getByRole('button',{name:'حفظ بنوك السؤال',exact:true});
   if(await saveBtn.count()){ await saveBtn.click(); await page.waitForTimeout(2600); }
   console.log(code,'bank saved');
   await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200);
   await page.getByLabel('مسار فلتر الأسئلة').selectOption({label:'مسار P3 SAMAR-TEST'}).catch(()=>{});
   await page.waitForTimeout(1800);
   flush();
 }
 await shot(page,'phase2-e-04-bank-assigned');
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
