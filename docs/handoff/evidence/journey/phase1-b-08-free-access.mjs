import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-free');
const log={calls:[],steps:{},note:'Targeted assignment UI not found in exam editor/placement/sessions/teacher tests; switching access to free to continue lifecycle. This does NOT prove assignment.'};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,350);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const body=async()=>await page.locator('body').innerText();
async function openCard(code,btnText='فتح / تعديل'){
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const clicked=await page.evaluate(({code,btnText})=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes(btnText));
   let best=null;
   for(const btn of btns){ let p=btn; for(let i=0;i<8&&p;i++){ const t=p.innerText||'';
     const other=(t.match(/(LC1|LC3|SAMAR)-[A-Z0-9-]+/g)||[]).filter(c=>c!==code);
     if(t.includes(code)&&t.length<450&&other.length===0){ if(!best||t.length<best.len) best={btn,len:t.length,text:t.slice(0,300)}; break; } p=p.parentElement; } }
   if(best){ best.btn.click(); return {len:best.len,text:best.text}; } return null;
 },{code,btnText});
 await page.waitForTimeout(3000); return clicked;
}
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3200); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 log.steps.open=await openCard('LC2-EXAM-1');
 log.steps.buttonsPublished=(await dump(page)).buttons;
 log.steps.returnDraft=await clickBtn(/إعادة للمسودة/);
 log.steps.afterReturn={buttons:(await dump(page)).buttons,tail:(await body()).slice(-900)};
 await shot(page,'phase1-b-34-returned-draft');
 // edit title + access
 const title=page.locator('input[placeholder*="الاختبار المحاكي الشامل"]');
 if(await title.count()) await title.fill('اختبار LC2 دورة الحياة المعدّل');
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(1800); }
 await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'مجاني للجميع'});
 const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
 await shot(page,'phase1-b-35-free-access-edit');
 log.steps.save=await clickBtn(/^حفظ الاختبار$/);
 log.steps.open2=await openCard('LC2-EXAM-1');
 log.steps.draftButtons=(await dump(page)).buttons;
 log.steps.submit=await clickBtn(/^إرسال للمراجعة$/);
 log.steps.open3=await openCard('LC2-EXAM-1');
 log.steps.pendingButtons=(await dump(page)).buttons;
 log.steps.approve=await clickBtn(/^اعتماد$/);
 log.steps.open4=await openCard('LC2-EXAM-1');
 log.steps.approvedButtons=(await dump(page)).buttons;
 log.steps.publish=await clickBtn(/^نشر الاختبار$/);
 await shot(page,'phase1-b-36-republished-free');
 // placement for new version
 log.steps.placementOpen=await openCard('LC2-EXAM-1','أماكن الظهور');
 log.steps.placementTail=(await body()).slice(-1400);
 const selects=page.locator('select');
 if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
 if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
 const cb2=page.locator('input[type=checkbox]').first(); if(await cb2.count()&&!(await cb2.isChecked())) await cb2.check().catch(()=>{});
 log.steps.placementAdd=await clickBtn(/^إضافة مكان الظهور$/);
 log.steps.placementAfter=(await body()).slice(-1200);
 await shot(page,'phase1-b-37-placement-free');
}catch(e){ log.error=String(e).slice(0,800); try{log.errorBody=(await body()).slice(-1800);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-08-free-access.json',log);
console.log(JSON.stringify({steps:Object.fromEntries(Object.entries(log.steps).filter(([k])=>!k.includes('Tail')&&!k.includes('After'))),placementAfter:log.steps.placementAfter?.slice(-600),calls:log.calls.map(c=>c.m+' '+c.s+' '+c.url),error:log.error},null,1));
await browser.close();
