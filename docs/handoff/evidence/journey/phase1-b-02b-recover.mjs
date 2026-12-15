import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-recover');
const log={calls:[],note:'phase1-b-02 openLC2 ancestor matched whole list and submitted LC3-EMPTY-1 to pending_review by mistake; this script attempts UI restore to draft and verifies correct LC2 card selection',steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
async function openCard(code){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const clicked=await page.evaluate((code)=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes('فتح'));
   let best=null;
   for(const btn of btns){ let p=btn; for(let i=0;i<8&&p;i++){ const t=p.innerText||''; if(t.includes(code) && t.length<600){ if(!best||t.length<best.len) best={btn,len:t.length,text:t.slice(0,300)}; break; } p=p.parentElement; } }
   if(best){ best.btn.click(); return best; } return null;
 },code);
 await page.waitForTimeout(3000); return clicked;
}
try{
 await login(page,'<redacted-email>');
 log.steps.openLC3=await openCard('LC3-EMPTY-1');
 log.steps.lc3Buttons=(await dump(page)).buttons;
 log.steps.lc3Tail=(await body()).slice(-1200);
 await shot(page,'phase1-b-12-lc3-accident-state');
 const back=page.locator('button').filter({hasText:/إعادة للمسودة|إرجاع لمسودة|رفض/}).first();
 log.steps.restoreBtnCount=await back.count();
 if(await back.count()){ log.steps.restoreBtnText=await back.innerText(); await back.click(); await page.waitForTimeout(3000);
   log.steps.afterRestore={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1500)};
   await shot(page,'phase1-b-13-lc3-restored');
 }
 log.steps.openLC2=await openCard('LC2-EXAM-1');
 log.steps.lc2Buttons=(await dump(page)).buttons;
 log.steps.lc2Tail=(await body()).slice(-1000);
 await shot(page,'phase1-b-14-lc2-correct-open');
}catch(e){ log.error=String(e).slice(0,600); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-02b-recover.json',log);
console.log(JSON.stringify(log,null,1).slice(0,7000));
await browser.close();
