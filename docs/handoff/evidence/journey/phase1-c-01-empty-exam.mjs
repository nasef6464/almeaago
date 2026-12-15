import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-admin-empty');
const log={cases:{},calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>(await page.locator('body').innerText()).slice(-3000);
try{
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 log.cases.listBefore={buttons:(await dump(page)).buttons.slice(0,40),hasLC3:(await page.locator('body').innerText()).includes('LC3')};
 // C-incomplete: open new, try advance blank
 await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(1800);
 log.cases.blankForm={inputs:(await dump(page)).inputs,buttons:(await dump(page)).buttons,tail:await body()};
 await shot(page,'phase1-c-01-blank-exam-form');
 const next1=page.getByRole('button',{name:/الانتقال للخطوة 2/}).first();
 log.cases.blankNextEnabled=await next1.isEnabled().catch(()=>null);
 if(await next1.count()){ await next1.click().catch(e=>log.cases.blankNextErr=String(e)); await page.waitForTimeout(1500); }
 log.cases.afterBlankNext={url:page.url(),tail:await body(),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-01-blank-next');
 // If still step1, fill minimal LC3 empty exam
 const codeInput=page.locator('input[placeholder*="EXAM-TAH"]').first();
 if(await codeInput.count() && await codeInput.isVisible().catch(()=>false)){
   await codeInput.fill('LC3-EMPTY-1');
   await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').first().fill('اختبار LC3 فارغ بلا أسئلة');
   const ta=page.locator('textarea').first(); if(await ta.count()) await ta.fill('LC3 empty');
   // select first non-empty path/subject options
   const pathSel=page.getByLabel('مسار الاختبار');
   const pathOpts=await pathSel.locator('option').allInnerTexts().catch(()=>[]);
   log.cases.pathOpts=pathOpts;
   // prefer SAMAR path if exists else second option
   const samar=pathOpts.find(o=>o.includes('SAMAR'));
   if(samar) await pathSel.selectOption({label:samar}); else if(pathOpts.length>1) await pathSel.selectOption({index:1});
   await page.waitForTimeout(1000);
   const subjSel=page.getByLabel('مادة الاختبار');
   const subjOpts=await subjSel.locator('option').allInnerTexts().catch(()=>[]);
   log.cases.subjOpts=subjOpts;
   const sSamar=subjOpts.find(o=>o.includes('SAMAR'));
   if(sSamar) await subjSel.selectOption({label:sSamar}); else if(subjOpts.length>1) await subjSel.selectOption({index:1});
   await page.waitForTimeout(700);
   const mode=page.locator('button').filter({hasText:'وضع اختبار رسمي'}).first();
   if(await mode.count()) await mode.click().catch(()=>{});
   await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1800);
   log.cases.step2={buttons:(await dump(page)).buttons,tail:await body()};
   await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
   log.cases.step3NoQuestions={buttons:(await dump(page)).buttons,tail:await body()};
   await shot(page,'phase1-c-01-empty-step3');
   // try advance to step4 with zero questions (double click)
   const next4=page.getByRole('button',{name:/الانتقال للخطوة 4/}).first();
   log.cases.next4Enabled=await next4.isEnabled().catch(()=>null);
   if(await next4.count()){ await next4.click().catch(()=>{}); await page.waitForTimeout(800); await next4.click().catch(()=>{}); await page.waitForTimeout(2000); }
   log.cases.step4={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:await body()};
   await shot(page,'phase1-c-01-empty-step4');
   // publish tab + save double-click
   const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
   if(await tab.count()){ await tab.click(); await page.waitForTimeout(1800); }
   log.cases.publishTab={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:await body()};
   try{ await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'مجاني للجميع'}); }catch(e){ log.cases.accessSelErr=String(e).slice(0,200); }
   const showCb=page.locator('input[type=checkbox]').first();
   if(await showCb.count() && !(await showCb.isChecked().catch(()=>true))) await showCb.check().catch(()=>{});
   const saveBtn=page.getByRole('button',{name:'حفظ الاختبار',exact:true}).first();
   if(await saveBtn.count()){
     // double click rapidly
     await saveBtn.click().catch(()=>{}); await page.waitForTimeout(150); await saveBtn.click().catch(()=>{});
     await page.waitForTimeout(4000);
   }
   log.cases.afterSave={url:page.url(),tail:await body(),buttons:(await dump(page)).buttons};
   await shot(page,'phase1-c-01-empty-after-save');
   // look for workflow buttons (submit review / approve / publish) in list or detail
   const wf=page.locator('button').filter({hasText:/إرسال للمراجعة|اعتماد|نشر/});
   log.cases.workflowButtons=await wf.allInnerTexts().catch(()=>[]);
 }
}catch(e){ log.error=String(e).slice(0,1000); await shot(page,'phase1-c-01-error'); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-01-empty-exam.json',log);
console.log(JSON.stringify({cases:Object.keys(log.cases),calls:log.calls,blankNextEnabled:log.cases.blankNextEnabled,afterBlankTail:log.cases.afterBlankNext?.tail?.slice(-800),step3Tail:log.cases.step3NoQuestions?.tail?.slice(-800),next4Enabled:log.cases.next4Enabled,afterSave:log.cases.afterSave,wf:log.cases.workflowButtons,error:log.error},null,1));
await browser.close();
