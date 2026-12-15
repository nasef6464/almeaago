import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-section-lesson');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2200);
await page.getByRole('button',{name:/تعديل \/ المنهج/}).first().click();
await page.waitForTimeout(2000);
let body=await page.locator('body').innerText();
log.sectionExists=body.includes('اسم القسم');
if(!log.sectionExists){ await page.getByRole('button',{name:'إضافة قسم',exact:true}).click(); await page.waitForTimeout(1200); }
// section name input: text input with empty placeholder (2nd input overall in builder)
const inputs=page.locator('input');
console.log('inputs count',await inputs.count());
for(let i=0;i<await inputs.count();i++){ console.log(i,await inputs.nth(i).getAttribute('type'),await inputs.nth(i).getAttribute('placeholder'),await inputs.nth(i).inputValue().catch(()=>'')); }
await inputs.nth(1).fill('قسم SAMAR-TEST');
await page.getByRole('button',{name:'حفظ',exact:true}).first().click();
await page.waitForTimeout(2200);
body=await page.locator('body').innerText();
log.sectionSaved=body.includes('قسم SAMAR-TEST');
console.log('sectionSaved',log.sectionSaved, body.slice(-600));
await shot(page,'admin-section-saved');
// close builder, go lessons tab
const close=page.getByRole('button',{name:/إغلاق باني الدورة/});
if(await close.count()) await close.click();
await page.waitForTimeout(1200);
await page.locator('a[href="/admin-dashboard/content?tab=lessons"]').first().click();
await page.waitForTimeout(2200);
body=await page.locator('body').innerText();
log.lessonsList=body.slice(-1200);
console.log('lessons list tail',log.lessonsList);
await page.getByRole('button',{name:/إضافة درس جديد/}).click();
await page.waitForTimeout(1200);
const d=await dump(page);
log.lessonForm={inputs:d.inputs,buttons:d.buttons.slice(-25),tail:(await page.locator('body').innerText()).slice(-2000)};
console.log('lesson inputs',JSON.stringify(d.inputs));
console.log('lesson tail',log.lessonForm.tail);
await shot(page,'admin-lesson-form');
log.events=events.filter(e=>e.type!=='reqfailed');
save('14-section-lesson.json',log);
await browser.close();
