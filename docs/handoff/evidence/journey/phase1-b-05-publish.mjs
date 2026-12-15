import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-publish');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
async function openCard(code,btnText='فتح'){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const clicked=await page.evaluate(({code,btnText})=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()===btnText||b.innerText.includes(btnText));
   let best=null;
   for(const btn of btns){ let p=btn; for(let i=0;i<8&&p;i++){ const t=p.innerText||'';
     const otherCodes=(t.match(/(LC1|LC3|SAMAR)-[A-Z0-9-]+/g)||[]).filter(c=>c!==code);
     if(t.includes(code)&&t.length<450&&otherCodes.length===0){ if(!best||t.length<best.len) best={btn,len:t.length,text:t.slice(0,300)}; break; } p=p.parentElement; } }
   if(best){ best.btn.click(); return {len:best.len,text:best.text}; } return null;
 },{code,btnText});
 await page.waitForTimeout(3000); return clicked;
}
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3200); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 log.steps.open=await openCard('LC2-EXAM-1','فتح / تعديل');
 log.steps.approvedButtons=(await dump(page)).buttons;
 log.steps.verify=(await body()).includes('LC2-EXAM-1');
 log.steps.publish=await clickBtn(/^نشر الاختبار$/);
 log.steps.afterPublish={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1500)};
 await shot(page,'phase1-b-24-published');
 // placement
 log.steps.placementOpen=await openCard('LC2-EXAM-1','أماكن الظهور');
 log.steps.placement={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await body()).slice(-1600)};
 await shot(page,'phase1-b-25-placement');
 const selects=page.locator('select');
 if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
 if(await selects.count()>=2) await selects.nth(1).selectOption({label:'يرث الاختبار'}).catch(()=>{});
 const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
 log.steps.placementAdd=await clickBtn(/^إضافة مكان الظهور$/);
 log.steps.placementAfter=(await body()).slice(-1400);
 await shot(page,'phase1-b-26-placement-added');
 // sessions (assignment channels?)
 log.steps.sessionsOpen=await openCard('LC2-EXAM-1','الجلسات');
 log.steps.sessions={buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs,tail:(await body()).slice(-2500)};
 await shot(page,'phase1-b-27-sessions');
}catch(e){ log.error=String(e).slice(0,800); try{log.errorBody=(await body()).slice(-2000);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-05-publish.json',log);
console.log(JSON.stringify({open:log.steps.open,approvedButtons:log.steps.approvedButtons,publish:log.steps.publish,afterPublishButtons:log.steps.afterPublish?.buttons,placementOpen:log.steps.placementOpen,placementAfter:log.steps.placementAfter?.slice(-700),sessionsOpen:log.steps.sessionsOpen,sessionsTail:log.steps.sessions?.tail?.slice(-1200),calls:log.calls,error:log.error},null,1));
await browser.close();
