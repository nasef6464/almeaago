import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const kind=process.argv[2]||'train'; // train | mock
const cfg=kind==='train'
 ? {code:'P3-TRAIN-1',title:'تدريب P3 SAMAR-TEST المرن',modeBtn:/وضع تدريب مرن/,mock:false}
 : {code:'P3-MOCK-1',title:'محاكي P3 SAMAR-TEST',modeBtn:/محاكي قياس رسمي/,mock:true};
const browser=await launch(); const {page}=await newPage(browser,'e-'+kind);
const log={steps:[],calls:[],kind}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save(`phase2-e-05-${kind}.json`,log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/assessments',3400);
 if(!(await body(page)).includes(cfg.code)){
  await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(2000);
  if(cfg.mock){ await page.locator('button').filter({hasText:cfg.modeBtn}).first().click(); await page.waitForTimeout(900); }
  await page.locator('input[placeholder*="EXAM-TAH"]').fill(cfg.code);
  await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').fill(cfg.title);
  await page.locator('textarea').first().fill('تعليمات '+cfg.title);
  await page.getByLabel('مسار الاختبار').selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(800);
  await page.getByLabel('مادة الاختبار').selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(700);
  if(!cfg.mock){ const m=page.locator('button').filter({hasText:cfg.modeBtn}).first(); if(await m.count()) await m.click().catch(()=>{}); await page.waitForTimeout(600); }
  let d=await dump(page); log.step1={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-1800)};
  await shot(page,`phase2-e-05-${kind}-step1`); flush();
  await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(2200);
  d=await dump(page); log.step2={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3000)};
  console.log('step2 buttons',JSON.stringify(d.buttons)); console.log('step2 tail',log.step2.tail);
  await shot(page,`phase2-e-05-${kind}-step2`); flush();
  if(cfg.mock){
    const addSec=page.locator('button').filter({hasText:/إضافة قسم مخصص/}).first();
    if(await addSec.count()){ await addSec.click(); await page.waitForTimeout(1200); }
    await page.locator('input[placeholder*="عنوان القسم"]').first().fill('قسم P3 الأول');
    await page.locator('input[type=number]').first().fill('5');
    const addSec2=page.locator('button').filter({hasText:/إضافة قسم مخصص/}).first();
    if(await addSec2.count()){ await addSec2.click(); await page.waitForTimeout(1200); }
    const titles=page.locator('input[placeholder*="عنوان القسم"]');
    if(await titles.count()>1) await titles.nth(1).fill('قسم P3 الثاني');
    const nums=page.locator('input[type=number]');
    if(await nums.count()>1) await nums.nth(1).fill('5');
    await shot(page,'phase2-e-05-mock-sections');
  }
  await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2800);
  const subjSearch=page.locator('select').filter({has:page.locator('option',{hasText:'اختر المادة للبحث'})}).first();
  if(await subjSearch.count()){ await subjSearch.selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(2800); }
  let b=await body(page);
  log.step3tail=b.slice(b.indexOf('بنك الأسئلة'),b.indexOf('بنك الأسئلة')+1500);
  console.log('step3',log.step3tail);
  for(const code of ['P3-Q1','P3-Q2','P3-Q3','P3-Q4']){
    const ok=await page.evaluate((code)=>{
      const btns=[...document.querySelectorAll('button')].filter(x=>x.innerText.includes('إضافة للاختبار'));
      for(const btn of btns){ let p=btn; for(let i=0;i<4&&p;i++){ const t=p.innerText||'';
        if(t.includes(code)&&!t.includes('P3-Q5')&&t.length<600){btn.click();return true;} p=p.parentElement; } }
      return false;
    },code);
    console.log('add',code,ok); await page.waitForTimeout(1100);
  }
  b=await body(page);
  log.selected=b.match(/إجمالي الأسئلة في الاختبار حالياً: (\d+)/)?.[1];
  console.log('selected',log.selected);
  if(cfg.mock){
    for(let i=1;i<=4;i++){
      const sel=page.getByLabel('قسم السؤال '+i);
      if(await sel.count()) await sel.selectOption({label:i<=2?'قسم P3 الأول':'قسم P3 الثاني'}).catch(e=>console.log('sec',i,String(e).slice(0,100)));
    }
    await page.waitForTimeout(600);
  }
  await shot(page,`phase2-e-05-${kind}-questions`); flush();
  await page.getByRole('button',{name:/الانتقال للخطوة 4/}).click(); await page.waitForTimeout(2400);
  d=await dump(page); log.step4={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3000)};
  console.log('step4 tail',log.step4.tail);
  const nums=page.locator('input[type=number]');
  const vals=['10','50','3'];
  for(let i=0;i<Math.min(3,await nums.count());i++) await nums.nth(i).fill(vals[i]).catch(()=>{});
  const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
  if(await tab.count()){ await tab.click(); await page.waitForTimeout(2000); }
  d=await dump(page); log.publishTab={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3000)};
  console.log('publish tail',log.publishTab.tail);
  await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'مجاني للجميع'}).catch(()=>{});
  const showCb=page.locator('input[type=checkbox]').first();
  if(await showCb.count()&&!(await showCb.isChecked())) await showCb.check().catch(async()=>{await page.locator('label').filter({hasText:'إظهار الاختبار للطلاب'}).first().click().catch(()=>{});});
  await shot(page,`phase2-e-05-${kind}-publish-tab`); flush();
  await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click(); await page.waitForTimeout(3800);
 }
 step(log,kind+'-saved',(await body(page)).includes(cfg.code),(await body(page)).slice(-500));
 await shot(page,`phase2-e-05-${kind}-saved`); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
