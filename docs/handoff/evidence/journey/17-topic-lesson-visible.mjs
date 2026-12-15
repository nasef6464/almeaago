import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-topic');
const log={};
await login(page,'<redacted-email>');
// topic
await page.locator('a[href="/admin-dashboard/content?tab=foundation"]').first().click();
await page.waitForTimeout(2200);
if(!(await page.locator('body').innerText()).includes('موضوع SAMAR-TEST')){
 await page.getByRole('button',{name:/إضافة موضوع/}).first().click();
 await page.waitForTimeout(1000);
 const selects=page.locator('select');
 await selects.nth(0).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(500);
 await selects.nth(1).selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(900);
 const texts=page.locator('input:not([type=checkbox]):not([type=number])');
 // order: code, parent search, title
 await texts.nth(0).fill('SAMARTOPIC');
 await texts.nth(2).fill('موضوع SAMAR-TEST التأسيسي');
 await page.locator('textarea').first().fill('وصف موضوع SAMAR-TEST');
 const skillEl=page.locator('button,label').filter({hasText:'مهارة SAMAR-TEST'}).first();
 if(await skillEl.count()) await skillEl.click().catch(()=>{});
 const visLbl=page.locator('label').filter({hasText:'ظاهر للمتعلم'}).first();
 if(await visLbl.count()) await visLbl.click().catch(()=>{});
 await shot(page,'admin-topic-filled');
 await page.getByRole('button',{name:'حفظ الموضوع',exact:true}).click();
 await page.waitForTimeout(2600);
}
let body=await page.locator('body').innerText();
log.topic={has:body.includes('موضوع SAMAR-TEST'),tail:body.slice(-900)};
console.log('topic',JSON.stringify(log.topic));
await shot(page,'admin-topic-saved');
// lesson visibility edit
await page.locator('a[href="/admin-dashboard/content?tab=lessons"]').first().click();
await page.waitForTimeout(2200);
await page.getByRole('button',{name:'تعديل',exact:true}).first().click();
await page.waitForTimeout(1800);
let d=await dump(page);
log.lessonEdit={tail:(await page.locator('body').innerText()).slice(-1200),buttons:d.buttons.slice(-20),inputs:d.inputs};
console.log('lesson edit tail',log.lessonEdit.tail);
const visLbl2=page.locator('label').filter({hasText:'ظاهر على المنصة'}).first();
if(await visLbl2.count()){ await visLbl2.click().catch(()=>{}); log.visToggled=true; }
await shot(page,'admin-lesson-edit-visible');
const saveBtn=page.getByRole('button',{name:/حفظ كمسودة|حفظ/}).last();
await saveBtn.click(); await page.waitForTimeout(2600);
body=await page.locator('body').innerText();
log.lessonAfterVis=body.slice(body.indexOf('درس SAMAR-TEST')-20,body.indexOf('درس SAMAR-TEST')+320);
console.log('lessonAfterVis',log.lessonAfterVis);
log.events=events.filter(e=>e.type!=='reqfailed');
save('17-topic.json',log);
await browser.close();
