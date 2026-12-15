import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-course');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-06.json',log);};
async function clickInCard(text,btnText){
 return await page.evaluate(({text,btnText})=>{
  const els=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes(btnText));
  for(const b of els){let p=b;for(let i=0;i<7&&p;i++){if(p.innerText&&p.innerText.includes(text)&&p.innerText.length<900){b.scrollIntoView({block:'center'});b.click();return true;}p=p.parentElement;}}
  return false;
 },{text,btnText});
}
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content',3400);
 if(!(await body(page)).includes('دورة P3')){
  await page.getByRole('button',{name:/إنشاء دورة جديدة/}).click(); await page.waitForTimeout(1400);
  await page.locator('input[placeholder*="أساسيات الكمي"]').fill('دورة P3 SAMAR-TEST');
  const s=page.locator('select');
  await s.nth(0).selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(600);
  await s.nth(1).selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(1400);
  const skill=page.locator('button,label').filter({hasText:'مهارة P3 SAMAR-TEST'}).first();
  if(await skill.count()) await skill.click().catch(()=>{});
  const vis=page.locator('label').filter({hasText:'إظهار على المنصة'}).first();
  if(await vis.count()){ const cb=vis.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await vis.click().catch(()=>{}); }
  let d=await dump(page); log.courseForm={buttons:d.buttons.slice(-25),tail:(await body(page)).slice(-1600)};
  await shot(page,'phase2-e-06-course-form');
  await page.getByRole('button',{name:'حفظ كمسودة',exact:true}).click(); await page.waitForTimeout(3400);
 }
 step(log,'course-create',(await body(page)).includes('دورة P3')); flush();
 await closeModal(page);
 // builder
 log.builderOpened=await clickInCard('دورة P3','تعديل / المنهج');
 await page.waitForTimeout(2800);
 let d=await dump(page);
 log.builder={buttons:d.buttons,tail:(await body(page)).slice(-2200)};
 console.log('builder buttons',JSON.stringify(d.buttons));
 await shot(page,'phase2-e-06-course-builder'); flush();
 if(!(await body(page)).includes('قسم P3')){
   const addSec=page.getByRole('button',{name:'إضافة قسم',exact:true});
   if(await addSec.count()){ await addSec.evaluate(e=>e.click()); await page.waitForTimeout(1600); }
   // section title input: first empty text input after course title
   const inputs=page.locator('input[type=text]:visible, input:not([type]):visible');
   log.builderInputs=await inputs.count();
   for(let i=0;i<await inputs.count();i++) console.log('input',i,await inputs.nth(i).getAttribute('placeholder'),await inputs.nth(i).inputValue().catch(()=>''));
   await page.locator('input').nth(1).fill('قسم P3 الأول').catch(()=>{});
   const saveBtn=page.getByRole('button',{name:'حفظ',exact:true}).first();
   if(await saveBtn.count()){ await saveBtn.evaluate(e=>e.click()); await page.waitForTimeout(2400); }
 }
 step(log,'course-section',(await body(page)).includes('قسم P3')); flush();
 // link lessons
 for(const lesson of ['درس P3 نصي','درس P3 فيديو']){
   const sel=page.locator('select').first();
   const opts=await sel.locator('option').allInnerTexts().catch(()=>[]);
   log['opts_'+lesson]=opts;
   const target=opts.find(o=>o.includes(lesson));
   console.log(lesson,'target',target,'opts',opts);
   if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(600);
     if(lesson.includes('نصي')){ const free=page.locator('label').filter({hasText:'معاينة مجانية'}).first();
       if(await free.count()){ const cb=free.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await free.click().catch(()=>{}); } }
     await page.getByRole('button',{name:'ربط الدرس',exact:true}).evaluate(e=>e.click());
     await page.waitForTimeout(2600);
   }
   flush();
 }
 log.builderAfterLink=(await body(page)).slice(-1800);
 console.log('afterLink',log.builderAfterLink);
 await shot(page,'phase2-e-06-course-linked'); flush();
 // price free
 const priceTab=page.getByRole('button',{name:/الأسعار والتجارة/}).first();
 if(await priceTab.count()){ await priceTab.evaluate(e=>e.click()); await page.waitForTimeout(1800);
   await page.locator('select').first().selectOption({label:'مجاني'}).catch(()=>{});
   await page.waitForTimeout(600);
   const sp=page.getByRole('button',{name:'حفظ الأسعار',exact:true});
   if(await sp.count()){ await sp.evaluate(e=>e.click()); await page.waitForTimeout(2600); }
 }
 step(log,'course-price-free',true,'attempted'); flush();
 // preview as student if button exists in builder
 const prev=page.getByRole('button',{name:/معاينة/}).first();
 log.previewBtn=await prev.count();
 if(await prev.count()){ await prev.evaluate(e=>e.click()); await page.waitForTimeout(3000);
   log.preview={url:page.url(),tail:(await body(page)).slice(-1800)};
   console.log('preview',log.preview.url,log.preview.tail);
   await shot(page,'phase2-e-06-course-preview'); flush();
   await page.goBack().catch(()=>{}); await page.waitForTimeout(2500);
 }
 const close=page.getByRole('button',{name:/إغلاق باني الدورة/});
 if(await close.count()){ await close.evaluate(e=>e.click()); await page.waitForTimeout(2400); }
 await nav(page,'/admin-dashboard/content',3400);
 // workflow row-scoped
 for(const label of ['إرسال للمراجعة','اعتماد','نشر']){
   const ok=await clickInCard('دورة P3',label);
   console.log(label,'clicked',ok);
   await page.waitForTimeout(3200);
   const b=await body(page); const idx=b.indexOf('دورة P3');
   log['after_'+label]=b.slice(Math.max(0,idx-100),idx+400);
   console.log('after',label,log['after_'+label]);
   flush();
 }
 await shot(page,'phase2-e-06-course-published'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
