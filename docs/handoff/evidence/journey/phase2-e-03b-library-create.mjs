import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-library-create');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-03b.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content?tab=library',3600);
 if(!(await body(page)).includes('عنصر مكتبة P3')){
  await page.getByRole('button',{name:/إضافة للمكتبة/}).click(); await page.waitForTimeout(1800);
  await page.locator('input').first().fill('عنصر مكتبة P3 SAMAR-TEST');
  const s=page.locator('select');
  await s.nth(0).selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(500);
  await s.nth(1).selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(900);
  await s.nth(2).selectOption({label:'PDF'}); await page.waitForTimeout(700);
  const file=page.locator('input[type=file]').first();
  if(await file.count()){ await file.setInputFiles('/home/hatch/workspace/tools/almeaa-stack/journey/phase2-e-p3-library.pdf'); await page.waitForTimeout(3500); }
  log.afterUpload=(await body(page)).slice(-1200); console.log('afterUpload',log.afterUpload); flush();
  await page.locator('textarea').first().fill('وصف عنصر مكتبة P3').catch(()=>{});
  const skillEl=page.locator('button,label').filter({hasText:'مهارة P3 SAMAR-TEST'}).first();
  if(await skillEl.count()) await skillEl.click().catch(()=>{});
  const vis=page.locator('label').filter({hasText:'ظاهر على المنصة'}).first();
  if(await vis.count()){ const cb=vis.locator('input[type=checkbox]'); if(await cb.count()&&!(await cb.isChecked())) await vis.click().catch(()=>{}); }
  await shot(page,'phase2-e-03-library-filled');
  await page.getByRole('button',{name:'حفظ',exact:true}).last().click(); await page.waitForTimeout(3600);
 }
 step(log,'library-create',(await body(page)).includes('عنصر مكتبة P3'),(await body(page)).slice(-600));
 await shot(page,'phase2-e-03-library-saved'); flush();
 // approve row-scoped if button exists
 const r=page.locator('tr').filter({hasText:'عنصر مكتبة P3'}).first();
 log.rowBefore=await r.innerText().catch(()=>'no-row'); console.log('row',log.rowBefore);
 for(const name of ['إرسال للمراجعة','اعتماد']){
   const btn=r.getByRole('button',{name,exact:true}).first();
   if(await btn.count()){ await btn.click(); await page.waitForTimeout(3000); console.log('clicked',name); }
 }
 const r2=page.locator('tr').filter({hasText:'عنصر مكتبة P3'}).first();
 log.rowAfter=await r2.innerText().catch(()=>'no-row'); console.log('rowAfter',log.rowAfter);
 await shot(page,'phase2-e-03-library-approved'); flush();
 // link to topic
 await nav(page,'/admin-dashboard/content?tab=foundation',3200);
 const trow=page.locator('tr').filter({hasText:'موضوع P3'}).first();
 await trow.getByRole('button',{name:/تعديل \/ روابط/}).click(); await page.waitForTimeout(2200);
 const search=page.locator('input[placeholder*="ابحث في المكتبة"]').first();
 if(await search.count()){ await search.fill('P3'); await page.waitForTimeout(2200); }
 const sel=page.getByLabel('اختر عنصر مكتبة للربط');
 const opts=await sel.locator('option').allInnerTexts().catch(()=>[]);
 log.libLinkOpts=opts; console.log('lib opts',opts);
 const target=opts.find(o=>o.includes('P3'));
 if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(500);
   await page.getByRole('button',{name:'ربط عنصر المكتبة',exact:true}).click(); await page.waitForTimeout(2800); }
 log.topicAfterLibLink=(await body(page)).slice(-1400);
 step(log,'topic-link-library',!!target,target||'no option');
 await shot(page,'phase2-e-03-topic-lib-linked'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
