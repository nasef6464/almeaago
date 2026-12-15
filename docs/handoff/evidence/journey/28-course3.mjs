import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-course3');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2400);
if(!(await page.locator('body').innerText()).includes('دورة SAMAR-TEST الثالثة')){
 await page.getByRole('button',{name:/إنشاء دورة جديدة/}).click(); await page.waitForTimeout(1000);
 await page.locator('input[placeholder*="أساسيات الكمي"]').fill('دورة SAMAR-TEST الثالثة');
 const s=page.locator('select');
 await s.nth(0).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(500);
 await s.nth(1).selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(1200);
 const skill=page.locator('button,label').filter({hasText:'مهارة SAMAR-TEST'}).first();
 if(await skill.count()) await skill.click().catch(()=>{});
 const vis=page.locator('label').filter({hasText:'إظهار على المنصة'}).first();
 if(await vis.count()) await vis.click().catch(()=>{});
 await page.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
 await page.waitForTimeout(2600);
}
// edit first row (course3 newest first?)
let body=await page.locator('body').innerText();
log.row=body.slice(body.indexOf('دورة SAMAR-TEST الثالثة')-20,body.indexOf('دورة SAMAR-TEST الثالثة')+400);
console.log('row',log.row);
await page.getByRole('button',{name:/تعديل \/ المنهج/}).first().click();
await page.waitForTimeout(2200);
body=await page.locator('body').innerText();
console.log('builder',body.slice(body.indexOf('تعديل الدورة'),body.indexOf('تعديل الدورة')+250));
if(!body.includes('اسم القسم')){ await page.getByRole('button',{name:'إضافة قسم',exact:true}).click(); await page.waitForTimeout(1500); }
await page.locator('input').nth(1).fill('قسم SAMAR-TEST الثالث');
await page.getByRole('button',{name:'حفظ',exact:true}).first().click(); await page.waitForTimeout(1800);
const sel=page.locator('select').first();
const opts=await sel.locator('option').allInnerTexts();
const target=opts.find(o=>o.includes('الثاني'));
if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(500);
 const free=page.locator('label').filter({hasText:'معاينة مجانية'}).first();
 if(await free.count()) await free.click().catch(()=>{});
 await page.getByRole('button',{name:'ربط الدرس',exact:true}).click(); await page.waitForTimeout(2000);
}
await page.getByRole('button',{name:/الأسعار والتجارة/}).click(); await page.waitForTimeout(1400);
await page.locator('select').first().selectOption({label:'مجاني'}).catch(()=>{});
await page.waitForTimeout(500);
await page.getByRole('button',{name:'حفظ الأسعار',exact:true}).click(); await page.waitForTimeout(2000);
const close=page.getByRole('button',{name:/إغلاق باني الدورة/});
if(await close.count()) await close.click();
await page.waitForTimeout(2000);
const send=page.getByRole('button',{name:'إرسال للمراجعة',exact:true}).first();
if(await send.count()){ await send.click(); await page.waitForTimeout(2400); }
body=await page.locator('body').innerText();
log.afterSend=body.slice(body.indexOf('دورة SAMAR-TEST الثالثة')-20,body.indexOf('دورة SAMAR-TEST الثالثة')+400);
console.log('afterSend',log.afterSend);
const approve=page.getByRole('button',{name:'اعتماد',exact:true}).first();
if(await approve.count()){ await approve.click(); await page.waitForTimeout(2600); }
body=await page.locator('body').innerText();
log.afterApprove=body.slice(body.indexOf('دورة SAMAR-TEST الثالثة')-20,body.indexOf('دورة SAMAR-TEST الثالثة')+500);
console.log('afterApprove',log.afterApprove);
const pub=page.getByRole('button',{name:'نشر',exact:true}).first();
if(await pub.count()){ await pub.click(); await page.waitForTimeout(2600); }
body=await page.locator('body').innerText();
log.afterPublish=body.slice(body.indexOf('دورة SAMAR-TEST الثالثة')-20,body.indexOf('دورة SAMAR-TEST الثالثة')+500);
console.log('afterPublish',log.afterPublish);
await shot(page,'admin-course3-published');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('28-course3.json',log);
await browser.close();
