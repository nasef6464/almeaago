import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-republish');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
const body=async()=>await page.locator('body').innerText();
async function openCard(btnText='فتح / تعديل'){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
 const clicked=await page.evaluate((btnText)=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes(btnText));
   let best=null;
   for(const btn of btns){ let p=btn; for(let i=0;i<8&&p;i++){ const t=p.innerText||'';
     if(t.includes('LC2-EXAM-1')&&t.length<800){ if(!best||t.length<best.len) best={btn,len:t.length,text:t.slice(0,300)}; break; } p=p.parentElement; } }
   if(best){ best.btn.click(); return {len:best.len,text:best.text}; } return null;
 },btnText);
 await page.waitForTimeout(3000); return clicked;
}
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3200); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 log.steps.open=await openCard(); log.steps.draftButtons=(await dump(page)).buttons;
 log.steps.submit=await clickBtn(/^إرسال للمراجعة$/);
 log.steps.open2=await openCard(); log.steps.pendingButtons=(await dump(page)).buttons;
 log.steps.approve=await clickBtn(/^اعتماد$/);
 log.steps.open3=await openCard(); log.steps.approvedButtons=(await dump(page)).buttons;
 log.steps.publish=await clickBtn(/^نشر الاختبار$/);
 await shot(page,'phase1-b-38-republished');
 log.steps.placementOpen=await openCard('أماكن الظهور');
 log.steps.placementTail=(await body()).slice(-1300);
 const selects=page.locator('select');
 if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
 if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
 const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
 log.steps.placementAdd=await clickBtn(/^إضافة مكان الظهور$/);
 log.steps.placementAfter=(await body()).slice(-1200);
 await shot(page,'phase1-b-39-placement-v3');
}catch(e){ log.error=String(e).slice(0,600); try{log.errorBody=(await body()).slice(-1500);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-09-republish.json',log);
console.log(JSON.stringify({steps:{open:log.steps.open,submit:log.steps.submit,pending:log.steps.pendingButtons,approve:log.steps.approve,publish:log.steps.publish,placementOpen:log.steps.placementOpen,placementAdd:log.steps.placementAdd},placementAfter:log.steps.placementAfter?.slice(-600),calls:log.calls,error:log.error},null,1));
await browser.close();
