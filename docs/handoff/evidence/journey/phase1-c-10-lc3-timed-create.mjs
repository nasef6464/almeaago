import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-lc3-timed');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,350);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1800);
try{
 await login(page,'<redacted-email>');
 await page.waitForTimeout(2000); await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(8000); log.steps.urlAfterNav=page.url(); log.steps.bodyStart=(await page.locator('body').innerText()).slice(0,600);
 await page.locator('input[placeholder*="بحث"]').first().fill('LC3-TIMED-1'); await page.waitForTimeout(1800);
 if((await page.locator('body').innerText()).includes('LC3-TIMED-1')){ log.steps.exists=true; }
 else{
  await page.locator('input[placeholder*="بحث"]').first().fill(''); await page.waitForTimeout(1000);
  await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(1500);
  await page.locator('input[placeholder*="EXAM-TAH"]').first().fill('LC3-TIMED-1');
  await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').first().fill('اختبار LC3 مؤقت محاولة واحدة');
  const ta=page.locator('textarea').first(); if(await ta.count()) await ta.fill('LC3 timed');
  const ps=page.getByLabel('مسار الاختبار'); const po=await ps.locator('option').allInnerTexts();
  await ps.selectOption({label:po.find(o=>o.includes('SAMAR'))||po[1]}); await page.waitForTimeout(1000);
  const ss=page.getByLabel('مادة الاختبار'); const so=await ss.locator('option').allInnerTexts();
  await ss.selectOption({label:so.find(o=>o.includes('SAMAR'))||so[1]}); await page.waitForTimeout(600);
  const mode=page.locator('button').filter({hasText:'وضع اختبار رسمي'}).first(); if(await mode.count()) await mode.click().catch(()=>{});
  await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1500);
  await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(3000);
  log.steps.step3tail=await tail();
  const adds=page.locator('button').filter({hasText:/إضافة للاختبار/});
  log.steps.addButtons=await adds.count();
  if(await adds.count()){ await adds.first().click(); await page.waitForTimeout(1200); }
  log.steps.afterAdd=await tail();
  await shot(page,'phase1-c-10-timed-questions');
  await page.getByRole('button',{name:/الانتقال للخطوة 4/}).click(); await page.waitForTimeout(2500);
  log.steps.step4={inputs:(await dump(page)).inputs,tail:await tail()};
  const nums=page.locator('input[type=number]');
  log.steps.numCount=await nums.count();
  const vals=['1','50','1'];
  for(let i=0;i<Math.min(3,await nums.count());i++) await nums.nth(i).fill(vals[i]);
  log.steps.numVals=await nums.evaluateAll(els=>els.map(e=>e.value)).catch(()=>[]);
  const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
  if(await tab.count()){ await tab.click(); await page.waitForTimeout(1800); }
  try{await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'مجاني للجميع'});}catch(e){}
  const cb=page.locator('input[type=checkbox]').first();
  if(await cb.count()&&!(await cb.isChecked().catch(()=>true))) await cb.check().catch(()=>{});
  await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).first().click(); await page.waitForTimeout(4500);
  log.steps.afterSave={tail:await tail(),buttons:(await dump(page)).buttons};
  await shot(page,'phase1-c-10-timed-saved');
 }
}catch(e){ log.error=String(e).slice(0,900); await shot(page,'phase1-c-10-error'); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-10-lc3-timed-create.json',log);
console.log(JSON.stringify({steps:{...log.steps,step3tail:log.steps.step3tail?.slice(-400),afterAdd:log.steps.afterAdd?.slice(-400),afterSave:log.steps.afterSave?.tail?.slice(-500)},calls:log.calls,error:log.error},null,1));
await browser.close();
