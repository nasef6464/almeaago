import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-fix-approve');
const log={calls:[],steps:{},note:'phase1-b-09 placement selector hit SAMAR-MOCK-1 and added free tests placement; hide it here. Then approve/publish LC2 via first-card verification.'};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
const body=async()=>await page.locator('body').innerText();
async function gotoList(){ await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(6000); return await body(); }
async function clickBtn(re){ const b=page.locator('button').filter({hasText:re}).first(); if(await b.count()){ await b.click(); await page.waitForTimeout(3200); return true;} return false; }
try{
 await login(page,'<redacted-email>');
 // --- hide accidental SAMAR-MOCK placement: find its أماكن الظهور by card text via DOM structure: buttons in order correspond to published cards; inspect list first
 let list=await gotoList();
 log.steps.listHead=list.slice(list.indexOf('الاختبارات المعروضة'),list.indexOf('الاختبارات المعروضة')+900);
 // click each أماكن الظهور until page title is SAMAR mock, then hide; abort loop max 4
 const visCount=await page.locator('button').filter({hasText:/^أماكن الظهور$/}).count();
 log.steps.visCount=visCount;
 for(let i=0;i<visCount;i++){
   await gotoList();
   await page.locator('button').filter({hasText:/^أماكن الظهور$/}).nth(i).click(); await page.waitForTimeout(3000);
   const b=await body();
   log.steps['vis_'+i]=b.slice(b.indexOf('أماكن ظهور الاختبار'),b.indexOf('أماكن ظهور الاختبار')+200);
   if(b.includes('محاكي SAMAR-TEST المدفوع')){
     log.steps.hideClicked=await clickBtn(/^إخفاء$/);
     log.steps.afterHide=(await body()).slice(-900);
     await shot(page,'phase1-b-40-samar-placement-hidden');
     break;
   }
 }
 // --- LC2 approve/publish: LC2 is first card; verify first code in list is LC2 before clicking first فتح
 list=await gotoList();
 const firstCode=list.slice(list.indexOf('الاختبارات المعروضة')).match(/(LC2|LC1|LC3|SAMAR)-[A-Z0-9-]+/)?.[0];
 log.steps.firstCode=firstCode;
 if(firstCode==='LC2-EXAM-1'){
   await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3200);
   log.steps.pendingVerify=(await body()).includes('LC2-EXAM-1');
   log.steps.pendingButtons=(await dump(page)).buttons;
   if(log.steps.pendingVerify) log.steps.approve=await clickBtn(/^اعتماد$/);
 }
 list=await gotoList();
 log.steps.firstCode2=list.slice(list.indexOf('الاختبارات المعروضة')).match(/(LC2|LC1|LC3|SAMAR)-[A-Z0-9-]+/)?.[0];
 if(log.steps.firstCode2==='LC2-EXAM-1'){
   await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3200);
   log.steps.approvedVerify=(await body()).includes('LC2-EXAM-1');
   log.steps.approvedButtons=(await dump(page)).buttons;
   if(log.steps.approvedVerify) log.steps.publish=await clickBtn(/^نشر الاختبار$/);
   await shot(page,'phase1-b-41-lc2-republished');
 }
 // placement v3: first أماكن الظهور should be LC2 (first card, published)
 list=await gotoList();
 log.steps.firstCode3=list.slice(list.indexOf('الاختبارات المعروضة')).match(/(LC2|LC1|LC3|SAMAR)-[A-Z0-9-]+/)?.[0];
 log.steps.listHead3=list.slice(list.indexOf('الاختبارات المعروضة'),list.indexOf('الاختبارات المعروضة')+500);
 if(log.steps.firstCode3==='LC2-EXAM-1'){
   await page.locator('button').filter({hasText:/^أماكن الظهور$/}).first().click(); await page.waitForTimeout(3200);
   const b=await body(); log.steps.placementVerify=b.includes('اختبار LC2');
   log.steps.placementTail=b.slice(-1100);
   if(log.steps.placementVerify){
     const selects=page.locator('select');
     if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
     if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
     const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
     log.steps.placementAdd=await clickBtn(/^إضافة مكان الظهور$/);
     log.steps.placementAfter=(await body()).slice(-1000);
     await shot(page,'phase1-b-42-placement-v3');
   }
 }
}catch(e){ log.error=String(e).slice(0,600); try{log.errorBody=(await body()).slice(-1500);}catch(_){} }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-10-fix-approve.json',log);
console.log(JSON.stringify({steps:log.steps,calls:log.calls,error:log.error},null,1).slice(0,8000));
await browser.close();
