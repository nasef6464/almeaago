import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step,waitText} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-lessons');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-02b.json',log);};
try{
 await loginE(page,'<redacted-email>');
 // subskill via edit main skill
 await nav(page,'/admin-dashboard?tab=skills');
 await page.getByRole('button',{name:'تعديل المهارة الرئيسة مهارة P3 SAMAR-TEST'}).click(); await page.waitForTimeout(1800);
 let d=await dump(page);
 log.skillEdit={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-2500)};
 console.log('skillEdit buttons',JSON.stringify(d.buttons)); console.log('skillEdit tail',log.skillEdit.tail);
 await shot(page,'phase2-e-02-skill-edit'); flush();
 const addSub=page.getByRole('button',{name:/فرعية/}).first();
 if(await addSub.count()){
   await addSub.click(); await page.waitForTimeout(1200);
   d=await dump(page); log.subForm={inputs:d.inputs,buttons:d.buttons.slice(-15),tail:(await body(page)).slice(-1500)};
   console.log('sub tail',log.subForm.tail); flush();
   // fill generic: code+name inputs in modal
   const texts=page.locator('input[type=text]:visible');
   const n=await texts.count(); log.subTextInputs=n;
   for(let i=0;i<n;i++) console.log('sub input',i,await texts.nth(i).getAttribute('placeholder'),await texts.nth(i).getAttribute('aria-label'));
 }
 await closeModal(page);
 // topic links
 await nav(page,'/admin-dashboard/content?tab=foundation',3200);
 const row=page.locator('tr').filter({hasText:'موضوع P3'}).first();
 await row.getByRole('button',{name:/تعديل \/ روابط/}).click(); await page.waitForTimeout(2200);
 d=await dump(page);
 log.topicLinks={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3500)};
 console.log('topicLinks buttons',JSON.stringify(d.buttons)); console.log('topicLinks tail',log.topicLinks.tail);
 await shot(page,'phase2-e-02-topic-links'); flush();
 const back=page.getByRole('button',{name:/^رجوع$/}).first();
 if(await back.count()){await back.click();await page.waitForTimeout(1500);}
 // lessons
 await nav(page,'/admin-dashboard/content?tab=lessons',3200);
 async function makeLesson(title,type,extra){
  if((await body(page)).includes(title)) return 'exists';
  await page.getByRole('button',{name:/إضافة درس جديد/}).click(); await page.waitForTimeout(1400);
  await page.locator('input').first().fill(title);
  const s=page.locator('select');
  await s.nth(0).selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(500);
  await s.nth(1).selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(700);
  await s.nth(2).selectOption({label:type}); await page.waitForTimeout(1000);
  await extra();
  const tas=page.locator('textarea');
  for(let i=0;i<await tas.count();i++) await tas.nth(i).fill('محتوى '+title+' للتحقق من الانعكاس عند الطالب.').catch(()=>{});
  const skillEl=page.locator('button,label').filter({hasText:'مهارة P3 SAMAR-TEST'}).first();
  if(await skillEl.count()) await skillEl.click().catch(()=>{});
  const vis=page.locator('label').filter({hasText:'ظاهر على المنصة'}).first();
  if(await vis.count()){ const cb=vis.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await vis.click().catch(()=>{}); }
  await shot(page,'phase2-e-02-lesson-'+(type==='فيديو'?'video':'text'));
  await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click(); await page.waitForTimeout(3400);
  return (await body(page)).includes(title)?'created':'not-visible:'+(await body(page)).slice(-300);
 }
 const v=await makeLesson('درس P3 فيديو SAMAR-TEST','فيديو',async()=>{
   const s=page.locator('select');
   await s.nth(3).selectOption({label:'Media/R2'}).catch(()=>{}); await page.waitForTimeout(900);
   let dd=await dump(page);
   log.mediaR2={fileInputs:await page.locator('input[type=file]').count(),buttons:dd.buttons.slice(-20),tail:(await body(page)).slice(-1500)};
   console.log('mediaR2 fileInputs',log.mediaR2.fileInputs,'tail',log.mediaR2.tail); flush();
   await s.nth(3).selectOption({label:'YouTube'}).catch(()=>{}); await page.waitForTimeout(700);
   await page.locator('input[type=url]').first().fill('https://www.youtube.com/watch?v=AAAAAAAAAAA');
   const num=page.locator('input[type=number]').first();
   if(await num.count()) await num.fill('120').catch(()=>{});
 });
 step(log,'lesson-video-create',v.startsWith('created')||v==='exists',v); flush();
 await closeModal(page);
 const t=await makeLesson('درس P3 نصي SAMAR-TEST','نص / مقال',async()=>{});
 step(log,'lesson-text-create',t.startsWith('created')||t==='exists',t); flush();
 await closeModal(page);
 // approve P3 lessons row-scoped
 for(const title of ['درس P3 فيديو','درس P3 نصي']){
   const r=page.locator('tr').filter({hasText:title}).first();
   log[title+' row']=await r.innerText().catch(()=>'no-row');
   const btn=r.getByRole('button',{name:'اعتماد',exact:true}).first();
   if(await btn.count()){ await btn.click(); await page.waitForTimeout(2800); }
   const r2=page.locator('tr').filter({hasText:title}).first();
   log[title+' after']=await r2.innerText().catch(()=>'no-row');
   console.log(title,'after',log[title+' after']);
 }
 await shot(page,'phase2-e-02-lessons-approved'); flush();
 // library
 await nav(page,'/admin-dashboard/content?tab=library',3400);
 d=await dump(page);
 log.library={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3200),fileInputs:await page.locator('input[type=file]').count()};
 console.log('library buttons',JSON.stringify(d.buttons)); console.log('library tail',log.library.tail);
 await shot(page,'phase2-e-02-library'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
