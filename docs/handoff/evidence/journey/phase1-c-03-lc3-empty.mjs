import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-lc3-empty');
const log={steps:{},calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,500);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-2500);
try{
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 if((await page.locator('body').innerText()).includes('LC3-EMPTY-1')){ log.steps.alreadyExists=true; }
 else{
  await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(1500);
  await page.locator('input[placeholder*="EXAM-TAH"]').first().fill('LC3-EMPTY-1');
  await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').first().fill('اختبار LC3 فارغ بلا أسئلة');
  const ta=page.locator('textarea').first(); if(await ta.count()) await ta.fill('LC3 empty exam');
  const pathSel=page.getByLabel('مسار الاختبار'); const po=await pathSel.locator('option').allInnerTexts();
  const p=po.find(o=>o.includes('SAMAR'))||po[1]; await pathSel.selectOption({label:p}); await page.waitForTimeout(1000);
  const subjSel=page.getByLabel('مادة الاختبار'); const so=await subjSel.locator('option').allInnerTexts();
  const s=so.find(o=>o.includes('SAMAR'))||so[1]; await subjSel.selectOption({label:s}); await page.waitForTimeout(600);
  log.steps.chosen={p,s};
  const mode=page.locator('button').filter({hasText:'وضع اختبار رسمي'}).first(); if(await mode.count()) await mode.click().catch(()=>{});
  await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1500);
  await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
  log.steps.step3={tail:await tail(),buttons:(await dump(page)).buttons};
  await shot(page,'phase1-c-03-empty-step3');
  const n4=page.getByRole('button',{name:/الانتقال للخطوة 4/}).first();
  log.steps.next4Enabled=await n4.isEnabled().catch(()=>null);
  await n4.click(); await page.waitForTimeout(2000);
  log.steps.step4={tail:await tail()};
  const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
  if(await tab.count()){ await tab.click(); await page.waitForTimeout(1500); }
  try{await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'مجاني للجميع'});}catch(e){}
  const cb=page.locator('input[type=checkbox]').first();
  if(await cb.count()&&!(await cb.isChecked().catch(()=>true))) await cb.check().catch(()=>{});
  const saveBtn=page.getByRole('button',{name:'حفظ الاختبار',exact:true}).first();
  await saveBtn.click(); await page.waitForTimeout(200); await saveBtn.click().catch(()=>{}); // double-click test
  await page.waitForTimeout(4000);
  log.steps.afterSaveDouble={url:page.url(),tail:await tail(),buttons:(await dump(page)).buttons};
  await shot(page,'phase1-c-03-empty-after-save');
 }
 // back to list, find LC3 row actions
 const back=page.locator('button').filter({hasText:'العودة لمركز الاختبارات'}).first();
 if(await back.count()){ await back.click(); await page.waitForTimeout(3000); }
 log.steps.list={hasLC3:(await page.locator('body').innerText()).includes('LC3'),tail:await tail(),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-03-list');
}catch(e){ log.error=String(e).slice(0,900); await shot(page,'phase1-c-03-error'); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-03-lc3-empty.json',log);
console.log(JSON.stringify({steps:Object.fromEntries(Object.entries(log.steps).map(([k,v])=>[k,typeof v==='object'?{...v,tail:v.tail?.slice(-700)}:v])),calls:log.calls,error:log.error},null,1));
await browser.close();
