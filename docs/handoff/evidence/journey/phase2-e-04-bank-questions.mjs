import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-bank-q');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 // bank
 await page.getByRole('button',{name:/إدارة البنوك/}).click(); await page.waitForTimeout(1400);
 await page.getByLabel('اختر المسار لإدارة البنوك').selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(700);
 await page.getByLabel('اختر المادة لإدارة البنوك').selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(2000);
 let d=await dump(page);
 log.bankPanel={buttons:d.buttons,inputs:d.inputs.slice(0,14),tail:(await body(page)).slice(-2200)};
 console.log('bank panel tail',log.bankPanel.tail); flush();
 if(!(await body(page)).includes('بنك P3')){
   const nameIn=page.locator('input[placeholder*="بنك"]').first();
   if(await nameIn.count()) await nameIn.fill('بنك P3 SAMAR-TEST');
   else await page.locator('input').nth(0).fill('بنك P3 SAMAR-TEST');
   const cbs=page.locator('input[type=checkbox]');
   // check placement checkboxes with labels تدريبات/مهارات/اختبارات/محاكيات/مكتبة
   for(const lbl of ['تدريبات','مهارات','اختبارات','محاكيات','مكتبة']){
     const l=page.locator('label').filter({hasText:lbl}).last();
     if(await l.count()){ const cb=l.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await l.click().catch(()=>{}); }
   }
   await shot(page,'phase2-e-04-bank-filled');
   await page.getByRole('button',{name:'حفظ البنك',exact:true}).click(); await page.waitForTimeout(3000);
 }
 step(log,'bank-create',(await body(page)).includes('بنك P3'),(await body(page)).slice(-500));
 await shot(page,'phase2-e-04-bank-saved'); flush();
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3400);
 // questions
 async function createQ({code,type,text,options,correctIdx,image}){
   if((await body(page)).includes(code)) return 'exists';
   await page.getByRole('button',{name:'سؤال جديد',exact:true}).click(); await page.waitForTimeout(1600);
   await page.getByLabel('كود السؤال الجديد').fill(code);
   await page.getByLabel('نوع السؤال الجديد').selectOption({label:type}); await page.waitForTimeout(600);
   await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(600);
   await page.getByLabel('مادة السؤال الجديد').selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(900);
   await page.getByLabel('المهارة الرئيسية للسؤال').selectOption({label:'مهارة P3 SAMAR-TEST'}).catch(()=>{});
   await page.waitForTimeout(500);
   const subOpts=await page.getByLabel('المهارة الفرعية للسؤال').locator('option').allInnerTexts().catch(()=>[]);
   log[code+' subOpts']=subOpts;
   await page.getByLabel('نص السؤال الجديد').fill(text);
   if(options) for(let i=0;i<options.length;i++){
     const opt=page.getByLabel('نص الخيار '+(i+1));
     if(await opt.count()) await opt.fill(options[i]).catch(()=>{});
   }
   if(correctIdx!=null){ const r=page.getByLabel('الإجابة الصحيحة '+(correctIdx+1)); if(await r.count()) await r.check().catch(async()=>await r.click().catch(()=>{})); }
   const expl=page.getByLabel('شرح السؤال الجديد');
   if(await expl.count()) await expl.fill('شرح P3: الإجابة الصحيحة موضحة هنا.').catch(()=>{});
   if(image){
     const f=page.getByLabel('ملف صورة السؤال');
     if(await f.count()){ await f.setInputFiles('/home/hatch/workspace/tools/almeaa-stack/journey/phase2-e-p3-test.png'); await page.waitForTimeout(3500); }
     log[code+' afterImage']=(await body(page)).slice(-900);
     console.log(code,'afterImage',log[code+' afterImage']);
   }
   await shot(page,'phase2-e-04-'+code);
   await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click(); await page.waitForTimeout(3400);
   const ok=(await body(page)).includes(code);
   await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200);
   await closeModal(page);
   return ok||(await body(page)).includes(code)?'created':'not-visible';
 }
 const qs=[
  {code:'P3-Q1',type:'اختيار من متعدد',text:'سؤال P3 الأول: ما ناتج 3 + 4؟',options:['6','7','8','9'],correctIdx:1},
  {code:'P3-Q2',type:'اختيار من متعدد',text:'سؤال P3 الثاني: ما ناتج 6 × 3؟',options:['12','15','18','21'],correctIdx:2},
  {code:'P3-Q3',type:'اختيار من متعدد',text:'سؤال P3 الثالث بالصورة: ما ناتج 10 - 4؟',options:['4','5','6','7'],correctIdx:2,image:true},
  {code:'P3-Q4',type:'صح / خطأ',text:'سؤال P3 الرابع: الشمس تشرق من الشرق.',options:['صح','خطأ'],correctIdx:0},
  {code:'P3-Q5',type:'مقالي',text:'سؤال P3 الخامس المقالي: اشرح فائدة التدريب اليومي.'},
  {code:'P3-Q6',type:'اختيار من متعدد',text:'سؤال P3 السادس للرفض: ما ناتج 1 + 1؟',options:['1','2','3','4'],correctIdx:1},
 ];
 for(const q of qs){ const r=await createQ(q); step(log,'q-create-'+q.code,r==='created'||r==='exists',r); flush(); }
 await shot(page,'phase2-e-04-questions-created');
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
