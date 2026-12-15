import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-admin-workflow');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,500);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
async function openLC2(){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const clicked=await page.evaluate(()=>{ const els=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes('فتح'));
  for(const btn of els){ let p=btn; for(let i=0;i<7&&p;i++){ if(p.innerText&&p.innerText.includes('LC2-EXAM-1')){ btn.click(); return true; } p=p.parentElement; } } return false; });
 await page.waitForTimeout(3000); return clicked;
}
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3000); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 log.steps.open1=await openLC2();
 log.steps.draftButtons=(await dump(page)).buttons;
 // questions tab assign Q3,Q4 to section2
 await clickBtn(/^الأسئلة$/); await page.waitForTimeout(1500);
 for(const n of [3,4]){ const s=page.getByLabel(`قسم السؤال ${n}`); if(await s.count()) await s.selectOption({label:'قسم LC2 الثاني'}).catch(e=>log.steps['assignErr'+n]=String(e).slice(0,200)); await page.waitForTimeout(600); }
 log.steps.questionsTail=(await body()).slice(-2500);
 await shot(page,'phase1-b-09-assign-sections');
 await clickBtn(/^حفظ الاختبار$/);
 log.steps.afterAssignSave={url:page.url(),tail:(await body()).slice(-1200),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-b-10-after-assign-save');
 // reopen and submit review
 log.steps.open2=await openLC2();
 log.steps.beforeSubmitButtons=(await dump(page)).buttons;
 log.steps.submitClicked=await clickBtn(/^إرسال للمراجعة$/);
 log.steps.afterSubmit={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1800)};
 await shot(page,'phase1-b-11-after-submit-review');
 // reject?
 const rej=page.locator('button').filter({hasText:/رفض|إرجاع|طلب تعديل/});
 log.steps.rejectButtons=await rej.allInnerTexts().catch(()=>[]);
 if(await rej.count()){ await rej.first().click(); await page.waitForTimeout(2000);
   log.steps.rejectDialog={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await body()).slice(-1800)};
   await shot(page,'phase1-b-12-reject-dialog');
   const ta=page.locator('textarea').last(); if(await ta.count()) await ta.fill('LC2: يحتاج تعديل العنوان قبل الاعتماد').catch(()=>{});
   const confirm=page.locator('button').filter({hasText:/تأكيد الرفض|^رفض$|إرسال الرفض/}).last();
   if(await confirm.count()){ await confirm.click(); await page.waitForTimeout(3000); }
   log.steps.afterReject={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1800)};
   await shot(page,'phase1-b-13-after-reject');
 }
}catch(e){ log.error=String(e).slice(0,800); try{log.errorBody=(await body()).slice(-2000); await shot(page,'phase1-b-02-error');}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-02-workflow.json',log);
console.log(JSON.stringify(log,null,1).slice(0,9000));
await browser.close();
