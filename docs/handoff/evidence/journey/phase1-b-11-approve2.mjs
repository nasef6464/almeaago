import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-approve2');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
const body=async()=>await page.locator('body').innerText();
async function gotoList(){ await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(6000); return await body(); }
function codes(list){ return [...list.slice(list.indexOf('الاختبارات المعروضة')).matchAll(/(LC2|LC1|LC3|SAMAR)-[A-Z0-9-]+(?= · الإصدار)/g)].map(m=>m[0]); }
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3500); return true;} return false; }
async function openByIndex(code,btnRe){
 const list=await gotoList(); const cs=codes(list); const idx=cs.indexOf(code);
 log.steps['codes_'+btnRe]=cs; log.steps['idx_'+code]=idx;
 if(idx<0) return false;
 await page.locator('button').filter({hasText:btnRe}).nth(idx).click(); await page.waitForTimeout(3500);
 return (await body()).includes(code);
}
try{
 await login(page,'<redacted-email>');
 // hide accidental SAMAR-MOCK placement: placement buttons only on published cards; published order from list segments containing منشور before code
 let list=await gotoList(); log.steps.codes0=codes(list);
 // try each placement button, verify title, hide only if SAMAR mock
 const visCount=await page.locator('button').filter({hasText:/أماكن الظهور/}).count(); log.steps.visCount=visCount;
 for(let i=0;i<visCount;i++){
   await gotoList();
   await page.locator('button').filter({hasText:/أماكن الظهور/}).nth(i).click(); await page.waitForTimeout(3500);
   const b=await body(); log.steps['visTitle_'+i]=b.slice(b.indexOf('أماكن ظهور الاختبار'),b.indexOf('أماكن ظهور الاختبار')+160);
   if(b.includes('محاكي SAMAR-TEST المدفوع')){ log.steps.hideClicked=await clickBtn(/إخفاء/); log.steps.afterHide=(await body()).slice(-800); await shot(page,'phase1-b-40-samar-placement-hidden'); break; }
 }
 // approve LC2
 log.steps.openPending=await openByIndex('LC2-EXAM-1',/فتح \/ تعديل/);
 log.steps.pendingButtons=(await dump(page)).buttons;
 if(log.steps.openPending) log.steps.approve=await clickBtn(/^اعتماد$/);
 log.steps.openApproved=await openByIndex('LC2-EXAM-1',/فتح \/ تعديل/);
 log.steps.approvedButtons=(await dump(page)).buttons;
 if(log.steps.openApproved) log.steps.publish=await clickBtn(/^نشر الاختبار$/);
 await shot(page,'phase1-b-41-lc2-republished');
 // placement: find placement button index among published: iterate and verify LC2 title before adding
 const vc2=await (async()=>{ await gotoList(); return await page.locator('button').filter({hasText:/أماكن الظهور/}).count(); })();
 log.steps.visCount2=vc2;
 for(let i=0;i<vc2;i++){
   await gotoList();
   await page.locator('button').filter({hasText:/أماكن الظهور/}).nth(i).click(); await page.waitForTimeout(3500);
   const b=await body(); log.steps['vis2Title_'+i]=b.slice(b.indexOf('أماكن ظهور الاختبار'),b.indexOf('أماكن ظهور الاختبار')+160);
   if(b.includes('اختبار LC2')){
     const selects=page.locator('select');
     if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
     if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
     const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
     log.steps.placementAdd=await clickBtn(/إضافة مكان الظهور/);
     log.steps.placementAfter=(await body()).slice(-1000);
     await shot(page,'phase1-b-42-placement-v3');
     break;
   }
 }
}catch(e){ log.error=String(e).slice(0,700); try{log.errorBody=(await body()).slice(-1500);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-11-approve2.json',log);
console.log(JSON.stringify({steps:log.steps,calls:log.calls,error:log.error},null,1).slice(0,9000));
await browser.close();
