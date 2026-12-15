import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-exam-publish');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/assessments"]').first().click();
await page.waitForTimeout(2800);
if(!(await page.locator('body').innerText()).includes('SAMAR-EXAM-1')){
 await page.getByRole('button',{name:/اختبار جديد/}).first().click();
 await page.waitForTimeout(1800);
 await page.locator('input[placeholder*="EXAM-TAH"]').fill('SAMAR-EXAM-1');
 await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').fill('اختبار SAMAR-TEST العادي المجاني');
 await page.locator('textarea').first().fill('تعليمات اختبار SAMAR-TEST');
 await page.getByLabel('مسار الاختبار').selectOption({label:'مسار SAMAR-TEST المعدّل'});
 await page.waitForTimeout(900);
 await page.getByLabel('مادة الاختبار').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
 await page.waitForTimeout(600);
 const mode=page.locator('button').filter({hasText:'وضع اختبار رسمي'}).first();
 if(await mode.count()) await mode.click().catch(()=>{});
 await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1500);
 await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
 for(let i=0;i<4;i++){ await page.locator('button').filter({hasText:/إضافة للاختبار/}).first().click(); await page.waitForTimeout(800); }
 await page.getByRole('button',{name:/الانتقال للخطوة 4/}).click(); await page.waitForTimeout(2000);
 // settings: time 10, pass 50, attempts 3 (number inputs order)
 const nums=page.locator('input[type=number]');
 const vals=['10','50','3'];
 for(let i=0;i<Math.min(3,await nums.count());i++) await nums.nth(i).fill(vals[i]);
 // الصلاحيات والنشر tab
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(2000); }
 let d=await dump(page);
 log.publishTab={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-4000)};
 console.log('publish buttons',JSON.stringify(d.buttons));
 console.log('publish inputs',JSON.stringify(d.inputs));
 console.log('publish tail',log.publishTab.tail);
 await shot(page,'admin-exam1-publish-tab');
 await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'مجاني للجميع'});
 const showCb=page.locator('input[type=checkbox]').first();
 if(!(await showCb.isChecked())) await showCb.check().catch(async()=>{ await page.locator('label').filter({hasText:'إظهار الاختبار للطلاب'}).first().click().catch(()=>{}); });
 await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
 await page.waitForTimeout(3500);
 let body=await page.locator('body').innerText();
 log.afterSave={url:page.url(),tail:body.slice(-2500)};
 console.log('afterSave',log.afterSave.url,log.afterSave.tail);
 await shot(page,'admin-exam1-saved');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('45-exam-publish.json',log);
await browser.close();
