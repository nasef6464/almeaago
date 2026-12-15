import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-course-p2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4500);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4500);
let body=await bodyText(page); console.log('LIST tail\n',body.slice(-2200));
const row=page.locator('tr').filter({hasText:'دورة P2 من المدرب'}).first();
console.log('row',await row.count(),await row.count()?await row.locator('button').allInnerTexts():'');
await row.locator('button').filter({hasText:/تعديل/}).first().click(); await page.waitForTimeout(4500);
console.log('pricing tab',await clickText(page,/الأسعار والتجارة/,false,3500));
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){
  const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  if(opts.includes('اختر نوع العرض')){ console.log('offer enabled',await sels.nth(i).isEnabled()); await sels.nth(i).selectOption({label:'مجاني'}).catch(e=>console.log('offer err',String(e).slice(0,150))); }
}
await page.waitForTimeout(1000);
console.log('save prices',await clickText(page,/حفظ الأسعار|حفظ عرض التجارة/,false,5000));
body=await bodyText(page); out.afterPrice=body.slice(-3500); await dshot(page,'phase2-d-49-admin-price');
console.log('AFTER PRICE\n',body.slice(-2800));
console.log('close',await clickText(page,/إغلاق باني الدورة/,false,4000));
// approval tab
console.log('review tab',await clickText(page,/^اعتماد المحتوى$/,true,4500));
body=await bodyText(page); out.review=body.slice(-4000); await dshot(page,'phase2-d-49-admin-review');
console.log('REVIEW\n',body.slice(-3200));
const mapping=await page.evaluate(()=>{
  const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='اعتماد');
  return btns.map((b,i)=>{ let el=b,txt=''; for(let k=0;k<6&&el;k++){ el=el.parentElement; if(el&&/دورة P2|دورة SAMAR/.test(el.innerText||'')){txt=el.innerText.slice(0,200);break;} } return {i,ctx:txt}; });
});
console.log('approve mapping',JSON.stringify(mapping)); out.mapping=mapping;
const target=mapping.find(m=>/دورة P2/.test(m.ctx)&&!/دورة SAMAR/.test(m.ctx));
if(target){ await page.locator('button').filter({hasText:/^اعتماد$/}).nth(target.i).click(); await page.waitForTimeout(5000); }
body=await bodyText(page); out.afterApprove=body.slice(-3500); await dshot(page,'phase2-d-49-admin-course-approved');
console.log('AFTER APPROVE\n',body.slice(-2800));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-49-admin-course-publish.json',{out,events});
await browser.close();
