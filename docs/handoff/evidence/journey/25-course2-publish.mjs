import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-course2-pub');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,160);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2400);
// edit course2 = first تعديل/المنهج
await page.getByRole('button',{name:/تعديل \/ المنهج/}).first().click();
await page.waitForTimeout(2200);
let body=await page.locator('body').innerText();
log.builderHead=body.slice(body.indexOf('تعديل الدورة'),body.indexOf('تعديل الدورة')+300);
console.log(log.builderHead);
if(!body.includes('اسم القسم')){
  await page.getByRole('button',{name:'إضافة قسم',exact:true}).click(); await page.waitForTimeout(1500);
}
const inputs=page.locator('input');
await inputs.nth(1).fill('قسم SAMAR-TEST الثاني');
await page.getByRole('button',{name:'حفظ',exact:true}).first().click();
await page.waitForTimeout(2000);
// link lesson2
const sel=page.locator('select').first();
const opts=await sel.locator('option').allInnerTexts();
console.log('opts',JSON.stringify(opts));
const target=opts.find(o=>o.includes('الثاني'));
if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(500);
  const free=page.locator('label').filter({hasText:'معاينة مجانية'}).first();
  if(await free.count()) await free.click().catch(()=>{});
  await page.getByRole('button',{name:'ربط الدرس',exact:true}).click(); await page.waitForTimeout(2200);
}
// pricing free
await page.getByRole('button',{name:/الأسعار والتجارة/}).click(); await page.waitForTimeout(1500);
await page.locator('select').first().selectOption({label:'مجاني'}).catch(()=>{});
await page.waitForTimeout(600);
await page.getByRole('button',{name:'حفظ الأسعار',exact:true}).click(); await page.waitForTimeout(2200);
const close=page.getByRole('button',{name:/إغلاق باني الدورة/});
if(await close.count()) await close.click();
await page.waitForTimeout(2000);
// send review (course2 first إرسال)
const send=page.getByRole('button',{name:'إرسال للمراجعة',exact:true}).first();
if(await send.count()){ await send.click(); await page.waitForTimeout(2500); }
body=await page.locator('body').innerText();
log.afterSend=body.slice(body.indexOf('دورة SAMAR-TEST الثانية')-20,body.indexOf('دورة SAMAR-TEST الثانية')+400);
console.log('afterSend',log.afterSend);
// approve first اعتماد (course2 row is first)
const approve=page.getByRole('button',{name:'اعتماد',exact:true}).first();
if(await approve.count()){ await approve.click(); await page.waitForTimeout(2800); }
body=await page.locator('body').innerText();
log.afterApprove=body.slice(body.indexOf('دورة SAMAR-TEST الثانية')-20,body.indexOf('دورة SAMAR-TEST الثانية')+500);
console.log('afterApprove',log.afterApprove);
const d=await dump(page); log.buttons=d.buttons;
console.log('buttons',JSON.stringify(d.buttons));
await shot(page,'admin-course2-after-approve');
console.log('calls',JSON.stringify(log.calls,null,1));
log.events=events.filter(e=>e.type!=='reqfailed');
save('25-course2.json',log);
await browser.close();
