import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-workflow2');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
async function openCard(code){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const clicked=await page.evaluate((code)=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes('فتح'));
   let best=null;
   for(const btn of btns){ let p=btn; for(let i=0;i<8&&p;i++){ const t=p.innerText||''; if(t.includes(code)&&t.length<600){ if(!best||t.length<best.len) best={btn,len:t.length,text:t.slice(0,300)}; break; } p=p.parentElement; } }
   if(best){ best.btn.click(); return {len:best.len,text:best.text}; } return null;
 },code);
 await page.waitForTimeout(3000); return clicked;
}
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(2800); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 log.steps.open=await openCard('LC2-EXAM-1');
 log.steps.verifyCode=(await body()).includes('LC2-EXAM-1 · v1');
 // navigate steps 2 then 3
 await clickBtn(/الانتقال للخطوة 2/);
 log.steps.step2Tail=(await body()).slice(-1200);
 await clickBtn(/الانتقال للخطوة 3/); await page.waitForTimeout(1500);
 log.steps.step3Inputs=(await dump(page)).inputs;
 for(const n of [3,4]){ const s=page.getByLabel(`قسم السؤال ${n}`); log.steps['q'+n+'count']=await s.count(); if(await s.count()) await s.selectOption({label:'قسم LC2 الثاني'}); await page.waitForTimeout(700); }
 log.steps.afterAssignTail=(await body()).slice(-2500);
 await shot(page,'phase1-b-15-sections-assigned');
 await clickBtn(/^حفظ الاختبار$/);
 log.steps.afterSave={tail:(await body()).slice(-1000)};
 // reopen submit
 log.steps.open2=await openCard('LC2-EXAM-1');
 log.steps.draftButtons=(await dump(page)).buttons;
 log.steps.submit=await clickBtn(/^إرسال للمراجعة$/);
 log.steps.afterSubmitList=(await body()).slice(-1600);
 await shot(page,'phase1-b-16-submitted-list');
 // open pending
 log.steps.open3=await openCard('LC2-EXAM-1');
 log.steps.pendingButtons=(await dump(page)).buttons;
 log.steps.pendingTail=(await body()).slice(-1500);
 await shot(page,'phase1-b-17-pending-review');
}catch(e){ log.error=String(e).slice(0,800); try{log.errorBody=(await body()).slice(-2000);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-03-workflow2.json',log);
console.log(JSON.stringify({steps:{open:log.steps.open,verifyCode:log.steps.verifyCode,q3:log.steps.q3count,q4:log.steps.q4count,draftButtons:log.steps.draftButtons,submit:log.steps.submit,pendingButtons:log.steps.pendingButtons,pendingTail:log.steps.pendingTail},calls:log.calls,error:log.error},null,1));
await browser.close();
