import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-approve');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
async function openCard(code,btnText='فتح'){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const clicked=await page.evaluate(({code,btnText})=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes(btnText));
   let best=null;
   for(const btn of btns){ let p=btn; for(let i=0;i<8&&p;i++){ const t=p.innerText||''; if(t.includes(code)&&t.length<600){ if(!best||t.length<best.len) best={btn,len:t.length,text:t.slice(0,300)}; break; } p=p.parentElement; } }
   if(best){ best.btn.click(); return {len:best.len,text:best.text}; } return null;
 },{code,btnText});
 await page.waitForTimeout(3000); return clicked;
}
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3000); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 // content approval section via sidebar link text
 await page.goto(BASE+'/admin-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
 const link=page.locator('a,button').filter({hasText:/اعتماد المحتوى/}).first();
 log.steps.approvalLinkCount=await link.count();
 if(await link.count()){ await link.click(); await page.waitForTimeout(3000);
   log.steps.contentApproval={url:page.url(),buttons:(await dump(page)).buttons,hasLC2:(await body()).includes('LC2'),tail:(await body()).slice(-2500)};
   await shot(page,'phase1-b-18-content-approval');
 }
 // back to exam pending, approve then publish
 log.steps.open=await openCard('LC2-EXAM-1');
 log.steps.pendingButtons=(await dump(page)).buttons;
 log.steps.hasReject=log.steps.pendingButtons.some(b=>/رفض/.test(b));
 log.steps.approveClicked=await clickBtn(/^اعتماد$/);
 log.steps.afterApprove={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1200)};
 await shot(page,'phase1-b-19-approved');
 log.steps.publishClicked=await clickBtn(/^نشر الاختبار$|^نشر$/);
 log.steps.afterPublish={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1500)};
 await shot(page,'phase1-b-20-published');
 // list: placement + sessions buttons for LC2
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 log.steps.listTail=(await body()).slice(-1800);
 log.steps.placementOpen=await openCard('LC2-EXAM-1','أماكن الظهور');
 log.steps.placement={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await body()).slice(-1800)};
 await shot(page,'phase1-b-21-placement');
 const selects=page.locator('select');
 if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
 if(await selects.count()>=2) await selects.nth(1).selectOption({label:'يرث الاختبار'}).catch(()=>{});
 const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
 log.steps.placementAdd=await clickBtn(/^إضافة مكان الظهور$/);
 log.steps.placementAfter=(await body()).slice(-1500);
 await shot(page,'phase1-b-22-placement-added');
 // sessions / assignment exploration
 log.steps.sessionsOpen=await openCard('LC2-EXAM-1','الجلسات');
 log.steps.sessions={url:page.url(),buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await body()).slice(-3000)};
 await shot(page,'phase1-b-23-sessions-assignment');
}catch(e){ log.error=String(e).slice(0,800); try{log.errorBody=(await body()).slice(-2000); await shot(page,'phase1-b-04-error');}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-04-approve.json',log);
console.log(JSON.stringify({contentApproval:log.steps.contentApproval&&{url:log.steps.contentApproval.url,hasLC2:log.steps.contentApproval.hasLC2,buttons:log.steps.contentApproval.buttons},hasReject:log.steps.hasReject,approve:log.steps.approveClicked,afterApproveButtons:log.steps.afterApprove?.buttons,publish:log.steps.publishClicked,afterPublishButtons:log.steps.afterPublish?.buttons,placementOpen:log.steps.placementOpen,placementAfter:log.steps.placementAfter?.slice(-600),sessions:log.steps.sessions&&{buttons:log.steps.sessions.buttons,inputs:log.steps.sessions.inputs,tail:log.steps.sessions.tail.slice(-1500)},calls:log.calls,error:log.error},null,1));
await browser.close();
