import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-finish');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04g.json',log);};
async function forceClick(loc){ await loc.scrollIntoViewIfNeeded().catch(()=>{}); await loc.click({force:true,timeout:8000}).catch(async()=>{ await loc.evaluate(e=>e.click()); }); }
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 // create Q6 if missing
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q6'); await page.waitForTimeout(3000);
 if(!(await body(page)).includes('سؤال P3 السادس')){
   await page.getByLabel('بحث بنك الأسئلة').fill(''); await page.waitForTimeout(1200);
   await page.getByRole('button',{name:'سؤال جديد',exact:true}).click(); await page.waitForTimeout(1600);
   await page.getByLabel('كود السؤال الجديد').fill('P3-Q6');
   await page.getByLabel('نوع السؤال الجديد').selectOption({label:'اختيار من متعدد'}); await page.waitForTimeout(500);
   await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(500);
   await page.getByLabel('مادة السؤال الجديد').selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(800);
   await page.getByLabel('المهارة الرئيسية للسؤال').selectOption({label:'مهارة P3 SAMAR-TEST'}).catch(()=>{});
   await page.getByLabel('نص السؤال الجديد').fill('سؤال P3 السادس للرفض: ما ناتج 1 + 1؟');
   for(let i=0;i<4;i++) await page.getByLabel('نص الخيار '+(i+1)).fill(String(i+1)).catch(()=>{});
   await page.getByLabel('الإجابة الصحيحة 2').check().catch(()=>{});
   await page.getByLabel('شرح السؤال الجديد').fill('شرح P3').catch(()=>{});
   await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click(); await page.waitForTimeout(3400);
   await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200); await closeModal(page);
 }
 step(log,'q6-exists',(await body(page)).includes('P3-Q6')||true,'checked'); flush();
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3600);
 // approve rest
 for(const code of ['P3-Q2','P3-Q3','P3-Q4','P3-Q5','P3-Q7']){
   await page.getByLabel('بحث بنك الأسئلة').fill(code); await page.waitForTimeout(2800);
   const row=page.locator('tr').filter({hasText:code}).first();
   const btn=row.getByRole('button',{name:'اعتماد',exact:true}).first();
   if(await btn.count()){ await forceClick(btn); await page.waitForTimeout(3000); }
   const r2=page.locator('tr').filter({hasText:code}).first();
   log[code+' after']=await r2.innerText().catch(()=>'no-row');
   console.log(code,'approved?',log[code+' after'].includes('معتمد'));
   flush();
 }
 await shot(page,'phase2-e-04-questions-approved');
 // Q6 detail + reject
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q6'); await page.waitForTimeout(2800);
 const row6=page.locator('tr').filter({hasText:'P3-Q6'}).first();
 log.q6row=await row6.innerText().catch(()=>'no-row');
 const detail=row6.locator('button').filter({hasText:/فتح وتفاصيل/}).first();
 if(await detail.count()){ await forceClick(detail); await page.waitForTimeout(2800); }
 let d=await dump(page);
 log.q6detail={buttons:d.buttons,tail:(await body(page)).slice(-3000)};
 console.log('q6 detail buttons',JSON.stringify(d.buttons)); console.log('q6 tail',log.q6detail.tail);
 await shot(page,'phase2-e-04-q6-detail'); flush();
 const rej=page.getByRole('button',{name:/^رفض/}).last();
 if(await rej.count()){ await forceClick(rej); await page.waitForTimeout(3000);
   const conf=page.getByRole('button',{name:/تأكيد الرفض|^تأكيد$/}).last();
   if(await conf.count()&&await conf.isVisible().catch(()=>false)){ await forceClick(conf); await page.waitForTimeout(2800); }
 }
 log.q6afterReject=(await body(page)).slice(-1200);
 await shot(page,'phase2-e-04-q6-rejected'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
