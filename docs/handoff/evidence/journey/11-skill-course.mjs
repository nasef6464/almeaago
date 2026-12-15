import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-skill-course');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard?tab=skills"]').first().click();
await page.waitForTimeout(2000);
if(!(await page.locator('body').innerText()).includes('مهارة SAMAR-TEST')){
  await page.getByRole('button',{name:/إضافة مهارة رئيسة/}).click();
  await page.waitForTimeout(900);
  await page.getByLabel('مادة المهارة').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
  await page.getByLabel('كود المهارة').fill('SAMARSKILL');
  await page.getByLabel('اسم المهارة').fill('مهارة SAMAR-TEST');
  await page.getByLabel('وصف المهارة').fill('مهارة اختبار قبول');
  await page.getByRole('button',{name:'حفظ المهارة',exact:true}).click();
  await page.waitForTimeout(2200);
}
log.skillCreated=(await page.locator('body').innerText()).includes('مهارة SAMAR-TEST');
console.log('skill',log.skillCreated);
await shot(page,'admin-skill-created');
// course now
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2000);
await page.getByRole('button',{name:/إنشاء دورة جديدة/}).click();
await page.waitForTimeout(900);
await page.locator('input[placeholder*="أساسيات الكمي"]').fill('دورة SAMAR-TEST');
const selects=page.locator('select');
await selects.nth(0).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(600);
await selects.nth(1).selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(1500);
let d=await dump(page);
log.courseSkills={tail:(await page.locator('body').innerText()).slice(-900),buttons:d.buttons.slice(-20),inputs:d.inputs};
console.log('course tail',log.courseSkills.tail);
// click skill chip/button/checkbox containing SAMAR
const skillEl=page.locator('button,label').filter({hasText:'مهارة SAMAR-TEST'}).first();
if(await skillEl.count()){ await skillEl.click(); await page.waitForTimeout(600); log.skillClicked=true; }
const cbs=page.locator('input[type=checkbox]');
for(let i=0;i<await cbs.count();i++){ const lbl=await cbs.nth(i).getAttribute('aria-label'); if(lbl&&lbl.includes('SAMAR')) await cbs.nth(i).check().catch(()=>{}); }
// show on platform checkbox = first of last 3? check all visible checkboxes except skill? just check إظهار label
const showLbl=page.locator('label').filter({hasText:'إظهار على المنصة'}).first();
if(await showLbl.count()) await showLbl.click().catch(()=>{});
await shot(page,'admin-course-ready');
await page.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
await page.waitForTimeout(2800);
const body=await page.locator('body').innerText();
log.courseSaved={hasCourse:body.includes('دورة SAMAR-TEST'),tail:body.slice(-1200),url:page.url()};
console.log('courseSaved',JSON.stringify(log.courseSaved));
await shot(page,'admin-course-saved');
log.events=events.filter(e=>e.type!=='reqfailed');
save('11-skill-course.json',log);
await browser.close();
