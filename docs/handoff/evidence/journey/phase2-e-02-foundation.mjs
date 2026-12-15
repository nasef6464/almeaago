import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step,waitText} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-foundation');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-02.json',log);};
try{
 await loginE(page,'<redacted-email>');
 // subskill: open P3 skill row
 await nav(page,'/admin-dashboard?tab=skills');
 const row=page.getByRole('button',{name:/مهارة P3 SAMAR-TEST 0 مهارات/}).first();
 if(await row.count()){ await row.click(); await page.waitForTimeout(1800); }
 let d=await dump(page);
 log.skillDetail={buttons:d.buttons,tail:(await body(page)).slice(-2000)};
 console.log('skill detail buttons',JSON.stringify(d.buttons)); flush();
 const addSub=page.getByRole('button',{name:/مهارة فرعية/}).first();
 if(await addSub.count() && !(await body(page)).includes('فرعية P3')){
   await addSub.click(); await page.waitForTimeout(1200);
   d=await dump(page); log.subForm={inputs:d.inputs,buttons:d.buttons.slice(-15),tail:(await body(page)).slice(-1200)};
   console.log('sub inputs',JSON.stringify(d.inputs)); console.log('sub tail',log.subForm.tail);
   await shot(page,'phase2-e-02-subskill-form'); flush();
 }
 step(log,'subskill-ui',!!log.subForm,log.subForm?'form opened':'no subskill button in detail');
 await closeModal(page);
 // topic create
 await nav(page,'/admin-dashboard/content?tab=foundation',3200);
 if(!(await body(page)).includes('موضوع P3')){
  await page.getByRole('button',{name:/إضافة موضوع/}).first().click(); await page.waitForTimeout(1400);
  const s=page.locator('select');
  await s.nth(0).selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(600);
  await s.nth(1).selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(900);
  const texts=page.locator('input:not([type=checkbox]):not([type=number])');
  await texts.nth(0).fill('P3TOPIC');
  await texts.nth(2).fill('موضوع P3 التأسيسي SAMAR-TEST');
  await page.locator('textarea').first().fill('وصف موضوع P3 التأسيسي');
  const skillEl=page.locator('button,label').filter({hasText:'مهارة P3 SAMAR-TEST'}).first();
  if(await skillEl.count()) await skillEl.click().catch(()=>{});
  const vis=page.locator('label').filter({hasText:'ظاهر للمتعلم'}).first();
  if(await vis.count()){ const cb=vis.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await vis.click().catch(()=>{}); }
  await shot(page,'phase2-e-02-topic-filled');
  await page.getByRole('button',{name:'حفظ الموضوع',exact:true}).click(); await page.waitForTimeout(3000);
 }
 step(log,'topic-create',await waitText(page,'موضوع P3',8000),(await body(page)).slice(-400));
 await shot(page,'phase2-e-02-topic-saved'); flush();
 // topic detail / linking UI: click topic row buttons
 d=await dump(page); log.foundationAfter={buttons:d.buttons,tail:(await body(page)).slice(-2000)};
 console.log('foundation buttons',JSON.stringify(d.buttons));
 const topicBtn=page.locator('button').filter({hasText:/موضوع P3/}).first();
 if(await topicBtn.count()){ await topicBtn.click().catch(()=>{}); await page.waitForTimeout(2000);
   d=await dump(page); log.topicDetail={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3000)};
   console.log('topic detail buttons',JSON.stringify(d.buttons)); console.log('topic detail tail',log.topicDetail.tail);
   await shot(page,'phase2-e-02-topic-detail'); flush();
 }
 // lessons: video + text
 await nav(page,'/admin-dashboard/content?tab=lessons',3200);
 async function makeLesson(title,type,fillExtra){
  if((await body(page)).includes(title)) return 'exists';
  await page.getByRole('button',{name:/إضافة درس جديد/}).click(); await page.waitForTimeout(1400);
  await page.locator('input').first().fill(title);
  const s=page.locator('select');
  await s.nth(0).selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(500);
  await s.nth(1).selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(700);
  await s.nth(2).selectOption({label:type}); await page.waitForTimeout(1000);
  await fillExtra();
  const tas=page.locator('textarea');
  for(let i=0;i<await tas.count();i++) await tas.nth(i).fill('محتوى '+title+' للتحقق من الانعكاس عند الطالب.').catch(()=>{});
  const skillEl=page.locator('button,label').filter({hasText:'مهارة P3 SAMAR-TEST'}).first();
  if(await skillEl.count()) await skillEl.click().catch(()=>{});
  const vis=page.locator('label').filter({hasText:'ظاهر على المنصة'}).first();
  if(await vis.count()){ const cb=vis.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await vis.click().catch(()=>{}); }
  await shot(page,'phase2-e-02-lesson-'+(type==='فيديو'?'video':'text'));
  await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click(); await page.waitForTimeout(3200);
  return (await body(page)).includes(title)?'created':'not-visible';
 }
 const v=await makeLesson('درس P3 فيديو SAMAR-TEST','فيديو',async()=>{
   const s=page.locator('select');
   // source select is 4th
   await s.nth(3).selectOption({label:'Media/R2'}).catch(()=>{});
   const url=page.locator('input[type=url]').first();
   if(await url.count()) await url.fill('https://example.com/p3-video.mp4');
   const num=page.locator('input[type=number]').first();
   if(await num.count()) await num.fill('120').catch(()=>{});
 });
 step(log,'lesson-video-create',v==='created'||v==='exists',v); flush();
 await closeModal(page);
 const t=await makeLesson('درس P3 نصي SAMAR-TEST','نص / مقال',async()=>{});
 step(log,'lesson-text-create',t==='created'||t==='exists',t); flush();
 await closeModal(page);
 // approval deferred to row-scoped script (avoid approving parallel tracks)
 const b=await body(page);
 log.lessonsAfterApprove=b.slice(b.indexOf('درس P3')-30,b.indexOf('درس P3')+700);
 console.log('lessonsAfterApprove',log.lessonsAfterApprove);
 await shot(page,'phase2-e-02-lessons-approved'); flush();
 // library tab
 await nav(page,'/admin-dashboard/content?tab=library',3400);
 d=await dump(page);
 log.library={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3200),fileInputs:await page.locator('input[type=file]').count()};
 console.log('library buttons',JSON.stringify(d.buttons)); console.log('library tail',log.library.tail);
 await shot(page,'phase2-e-02-library'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
