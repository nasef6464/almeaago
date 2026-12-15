import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-mock-complete');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/assessments"]').first().click();
await page.waitForTimeout(2800);
if(!(await page.locator('body').innerText()).includes('SAMAR-MOCK-1')){
 await page.getByRole('button',{name:/اختبار جديد/}).first().click();
 await page.waitForTimeout(1800);
 await page.locator('button').filter({hasText:/محاكي قياس رسمي/}).first().click();
 await page.waitForTimeout(800);
 await page.locator('input[placeholder*="EXAM-TAH"]').fill('SAMAR-MOCK-1');
 await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').fill('محاكي SAMAR-TEST المدفوع');
 await page.locator('textarea').first().fill('تعليمات المحاكي SAMAR-TEST');
 await page.getByLabel('مسار الاختبار').selectOption({label:'مسار SAMAR-TEST المعدّل'});
 await page.waitForTimeout(900);
 await page.getByLabel('مادة الاختبار').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
 await page.waitForTimeout(600);
 await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1800);
 await page.locator('button').filter({hasText:/إضافة قسم مخصص/}).first().click(); await page.waitForTimeout(1200);
 await page.locator('input[placeholder*="عنوان القسم"]').first().fill('قسم SAMAR-TEST الأول');
 await page.locator('input[type=number]').first().fill('5');
 await page.locator('button').filter({hasText:/إضافة قسم مخصص/}).first().click(); await page.waitForTimeout(1200);
 const titles=page.locator('input[placeholder*="عنوان القسم"]');
 if(await titles.count()>1) await titles.nth(1).fill('قسم SAMAR-TEST الثاني');
 const nums=page.locator('input[type=number]');
 if(await nums.count()>1) await nums.nth(1).fill('5');
 await shot(page,'admin-mock-sections');
 await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
 let d=await dump(page);
 log.step3={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-3000)};
 console.log('mock step3 buttons',JSON.stringify(d.buttons));
 console.log('mock step3 tail',log.step3.tail);
 await shot(page,'admin-mock-step3');
 const subjSearch=page.locator('select').filter({has:page.locator('option',{hasText:'اختر المادة للبحث'})}).first();
 if(await subjSearch.count()){ await subjSearch.selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(2500); }
 let body=await page.locator('body').innerText();
 log.afterSubjectSearch=body.slice(body.indexOf('بنك الأسئلة وانتقاء'),body.indexOf('بنك الأسئلة وانتقاء')+1200);
 console.log('afterSubjectSearch',log.afterSubjectSearch);
 for(let i=0;i<4;i++){
   const adds=page.locator('button').filter({hasText:/إضافة للاختبار/});
   if(!(await adds.count())) break;
   await adds.first().click(); await page.waitForTimeout(900);
 }
 body=await page.locator('body').innerText();
 log.selected=body.match(/إجمالي الأسئلة في الاختبار حالياً: (\d+)/)?.[1];
 console.log('mock selected',log.selected);
 await page.getByRole('button',{name:/الانتقال للخطوة 4/}).click(); await page.waitForTimeout(2000);
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(1800); }
 await page.getByLabel('سياسة وصول الاختبار').selectOption({label:'ضمن باقة / يحتاج تفعيل'});
 const showCb=page.locator('input[type=checkbox]').first();
 if(!(await showCb.isChecked())) await showCb.check().catch(()=>{});
 await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
 await page.waitForTimeout(3500);
 body=await page.locator('body').innerText();
 log.afterSave=body.slice(body.indexOf('الاختبارات المعروضة'),body.indexOf('الاختبارات المعروضة')+900);
 console.log('afterSave',log.afterSave);
 await shot(page,'admin-mock-saved');
 console.log('calls',JSON.stringify(log.calls));
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('51-mock.json',log);
await browser.close();
