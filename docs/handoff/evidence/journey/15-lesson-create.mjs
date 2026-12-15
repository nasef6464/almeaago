import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-lesson-create');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content?tab=lessons"]').first().click();
await page.waitForTimeout(2200);
const existing=(await page.locator('body').innerText()).includes('درس SAMAR-TEST');
if(!existing){
 await page.getByRole('button',{name:/إضافة درس جديد/}).click();
 await page.waitForTimeout(1000);
 await page.locator('input').first().fill('درس SAMAR-TEST النصي');
 const selects=page.locator('select');
 await selects.nth(0).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(600);
 await selects.nth(1).selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(800);
 await selects.nth(2).selectOption({label:'نص / مقال'}); await page.waitForTimeout(1000);
 let d=await dump(page);
 log.formAfter={inputs:d.inputs,buttons:d.buttons.slice(-25),tail:(await page.locator('body').innerText()).slice(-1500)};
 console.log('form tail',log.formAfter.tail);
 // textareas: fill description/content
 const tas=page.locator('textarea');
 for(let i=0;i<await tas.count();i++){ await tas.nth(i).fill('محتوى درس SAMAR-TEST: شرح تجريبي للتحقق من ظهوره للطالب.').catch(()=>{}); }
 // skill chip
 const skillEl=page.locator('button,label').filter({hasText:'مهارة SAMAR-TEST'}).first();
 if(await skillEl.count()){ await skillEl.click().catch(()=>{}); log.skillClicked=true; }
 const cbs=page.locator('input[type=checkbox]');
 for(let i=0;i<await cbs.count();i++){ const lbl=await cbs.nth(i).getAttribute('aria-label'); if(lbl&&lbl.includes('SAMAR')) await cbs.nth(i).check().catch(()=>{}); }
 await shot(page,'admin-lesson-filled');
 await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click();
 await page.waitForTimeout(2800);
}
const body=await page.locator('body').innerText();
log.after={hasLesson:body.includes('درس SAMAR-TEST'),tail:body.slice(-1200),url:page.url()};
console.log('after',JSON.stringify(log.after));
await shot(page,'admin-lesson-saved');
log.events=events.filter(e=>e.type!=='reqfailed');
save('15-lesson.json',log);
await browser.close();
