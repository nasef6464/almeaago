import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {ctx,page}=await newPage(browser,'lc2-admin-create');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
try{
 await login(page,'<redacted-email>');
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 log.steps.listBefore={hasLC2:(await body()).includes('LC2-EXAM-1'),buttons:(await dump(page)).buttons};
 if(!log.steps.listBefore.hasLC2){
  await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(1800);
  await page.locator('input[placeholder*="EXAM-TAH"]').fill('LC2-EXAM-1');
  await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').fill('اختبار LC2 دورة الحياة');
  await page.locator('textarea').first().fill('تعليمات LC2: أجب عن كل الأسئلة ثم سلّم.');
  await page.getByLabel('مسار الاختبار').selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(900);
  await page.getByLabel('مادة الاختبار').selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(600);
  const mode=page.locator('button').filter({hasText:'وضع اختبار رسمي'}).first(); if(await mode.count()) await mode.click().catch(()=>{});
  await shot(page,'phase1-b-01-step1-basic');
  await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1800);
  // two custom sections
  for(let i=0;i<2;i++){ await page.locator('button').filter({hasText:'إضافة قسم مخصص'}).first().click(); await page.waitForTimeout(900); }
  const titles=page.locator('input[placeholder*="عنوان القسم"]');
  log.steps.sectionInputs=await titles.count();
  if(await titles.count()>=2){ await titles.nth(0).fill('قسم LC2 الأول'); await titles.nth(1).fill('قسم LC2 الثاني'); }
  const nums=page.locator('input[type=number]');
  log.steps.sectionNumberInputs=await nums.count();
  for(let i=0;i<Math.min(2,await nums.count());i++) await nums.nth(i).fill('5');
  log.steps.step2={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await body()).slice(-1800)};
  await shot(page,'phase1-b-02-step2-sections');
  await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
  // subject search if needed
  const subj=page.getByLabel('مادة البحث في بنك الأسئلة');
  if(await subj.count()){ await subj.selectOption({label:'مادة SAMAR-TEST المعدّلة'}).catch(()=>{}); await page.waitForTimeout(2200); }
  log.steps.step3Before={tail:(await body()).slice(-3000),buttons:(await dump(page)).buttons};
  for(let i=0;i<4;i++){
    const adds=page.locator('button').filter({hasText:/إضافة للاختبار/});
    log.steps['adds_'+i]=await adds.count();
    if(await adds.count()){ await adds.first().click(); await page.waitForTimeout(900); }
  }
  let b=await body();
  log.steps.selectedCount=b.match(/إجمالي الأسئلة في الاختبار حالياً: (\d+)/)?.[1];
  log.steps.step3After={inputs:(await dump(page)).inputs,tail:b.slice(-3500)};
  await shot(page,'phase1-b-03-step3-questions');
  await page.getByRole('button',{name:/الانتقال للخطوة 4/}).click(); await page.waitForTimeout(2200);
  const n2=page.locator('input[type=number]'); const vals=['10','50','3'];
  log.steps.settingsNums=await n2.count();
  for(let i=0;i<Math.min(3,await n2.count());i++) await n2.nth(i).fill(vals[i]);
  log.steps.step4={tail:(await body()).slice(-1600)};
  await shot(page,'phase1-b-04-step4-settings');
  const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
  if(await tab.count()){ await tab.click(); await page.waitForTimeout(1800); }
  await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'خاص وموجه'}).catch(e=>log.steps.accessErr=String(e).slice(0,200));
  const cb=page.locator('input[type=checkbox]').first();
  if(await cb.count() && !(await cb.isChecked())) await cb.check().catch(()=>{});
  log.steps.publishTab={tail:(await body()).slice(-1200),inputs:(await dump(page)).inputs};
  await shot(page,'phase1-b-05-access-targeted');
  await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click(); await page.waitForTimeout(3500);
  b=await body();
  log.steps.afterSave={url:page.url(),hasLC2:b.includes('LC2-EXAM-1')||b.includes('اختبار LC2'),tail:b.slice(-1800),buttons:(await dump(page)).buttons};
  await shot(page,'phase1-b-06-saved-draft-list');
 }
 // reopen LC2: find its card open button - cards order newest first presumably; click open near LC2 text via evaluate
 const clicked=await page.evaluate(()=>{
   const els=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes('فتح'));
   // find card container containing LC2
   for(const btn of els){ let p=btn; for(let i=0;i<6&&p;i++){ if(p.innerText&&p.innerText.includes('LC2-EXAM-1')){ btn.click(); return true; } p=p.parentElement; } }
   return false;
 });
 log.steps.reopenClicked=clicked; await page.waitForTimeout(3000);
 let b=await body();
 log.steps.reopened={url:page.url(),buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,hasTitle:b.includes('اختبار LC2'),tail:b.slice(-2200)};
 await shot(page,'phase1-b-07-reopened-draft');
 // exit back to list (حفظ وخروج persistence already) then reopen again via reload
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
 b=await body();
 log.steps.afterReload={url:page.url(),hasLC2:b.includes('LC2'),buttons:(await dump(page)).buttons,tail:b.slice(-1500)};
 await shot(page,'phase1-b-08-after-reload');
}catch(e){ log.error=String(e).slice(0,800); try{await shot(page,'phase1-b-01-error'); log.errorBody=(await body()).slice(-2000);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-01-create.json',log);
console.log(JSON.stringify({steps:Object.fromEntries(Object.entries(log.steps).map(([k,v])=>[k,typeof v==='object'?JSON.stringify(v).slice(0,900):v])),calls:log.calls,error:log.error},null,1));
await browser.close();
