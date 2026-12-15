import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-approve-lib');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-02c.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content?tab=lessons',3400);
 if(!(await body(page)).includes('درس P3 نصي')){
  await page.getByRole('button',{name:/إضافة درس جديد/}).click(); await page.waitForTimeout(1400);
  await page.locator('input').first().fill('درس P3 نصي SAMAR-TEST');
  const s=page.locator('select');
  await s.nth(0).selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(500);
  await s.nth(1).selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(700);
  await s.nth(2).selectOption({label:'نص / مقال'}); await page.waitForTimeout(900);
  const tas=page.locator('textarea');
  for(let i=0;i<await tas.count();i++) await tas.nth(i).fill('محتوى درس P3 النصي: شرح تجريبي يظهر للطالب.').catch(()=>{});
  const skillEl=page.locator('button,label').filter({hasText:'مهارة P3 SAMAR-TEST'}).first();
  if(await skillEl.count()) await skillEl.click().catch(()=>{});
  const vis=page.locator('label').filter({hasText:'ظاهر على المنصة'}).first();
  if(await vis.count()){ const cb=vis.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await vis.click().catch(()=>{}); }
  await shot(page,'phase2-e-02-lesson-text');
  await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click(); await page.waitForTimeout(3400);
 }
 step(log,'lesson-text-create',(await body(page)).includes('درس P3 نصي')); flush();
 await closeModal(page);
 for(const title of ['درس P3 فيديو','درس P3 نصي']){
   const r=page.locator('tr').filter({hasText:title}).first();
   log[title+' before']=await r.innerText().catch(()=>'no-row');
   const btn=r.getByRole('button',{name:'اعتماد',exact:true}).first();
   if(await btn.count()){ await btn.click(); await page.waitForTimeout(3000); }
   const r2=page.locator('tr').filter({hasText:title}).first();
   log[title+' after']=await r2.innerText().catch(()=>'no-row');
   console.log(title,'after',log[title+' after']);
   flush();
 }
 await shot(page,'phase2-e-02-lessons-approved');
 // link text lesson to topic
 await nav(page,'/admin-dashboard/content?tab=foundation',3200);
 const row=page.locator('tr').filter({hasText:'موضوع P3'}).first();
 await row.getByRole('button',{name:/تعديل \/ روابط/}).click(); await page.waitForTimeout(2200);
 const search=page.locator('input[placeholder*="ابحث عن درس"]').first();
 if(await search.count()){ await search.fill('P3'); await page.waitForTimeout(2200); }
 const sel=page.getByLabel('اختر درسًا للربط');
 const opts=await sel.locator('option').allInnerTexts().catch(()=>[]);
 log.lessonLinkOpts=opts; console.log('lesson opts',opts);
 const target=opts.find(o=>o.includes('نصي'));
 if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(600);
   await page.getByRole('button',{name:'ربط الدرس',exact:true}).click(); await page.waitForTimeout(2800); }
 log.topicAfterLink=(await body(page)).slice(-1600);
 console.log('topicAfterLink',log.topicAfterLink);
 step(log,'topic-link-lesson',!!target&&log.topicAfterLink.includes('نصي'),target||'no option');
 await shot(page,'phase2-e-02-topic-linked'); flush();
 const back=page.getByRole('button',{name:/^رجوع$/}).first();
 if(await back.count()){await back.click();await page.waitForTimeout(1500);}
 // library
 await nav(page,'/admin-dashboard/content?tab=library',3600);
 let d=await dump(page);
 log.library={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3400),fileInputs:await page.locator('input[type=file]').count()};
 console.log('library buttons',JSON.stringify(d.buttons)); console.log('library tail',log.library.tail);
 await shot(page,'phase2-e-02-library'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
