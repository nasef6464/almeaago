import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-edit');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/taxonomy"]').first().click();
await page.waitForTimeout(2000);
await page.getByRole('button',{name:/SAMAR-TEST.*SAMARTEST/}).first().click();
await page.waitForTimeout(1500);
// edit path name
await page.getByRole('button',{name:'تعديل المسار',exact:true}).click();
await page.waitForTimeout(800);
await page.getByLabel('اسم المسار الجديد').fill('مسار SAMAR-TEST المعدّل');
await page.getByRole('button',{name:'حفظ المسار',exact:true}).click();
await page.waitForTimeout(2200);
log.pathEdited=(await page.locator('body').innerText()).includes('المعدّل');
console.log('pathEdited',log.pathEdited);
await shot(page,'admin-path-edited');
// add subject
await page.getByRole('button',{name:'إضافة مادة',exact:true}).first().click();
await page.waitForTimeout(1000);
let d=await dump(page);
log.subjectForm={inputs:d.inputs.slice(-10),buttons:d.buttons.slice(-15),tail:(await page.locator('body').innerText()).slice(-1000)};
await shot(page,'admin-subject-form');
console.log('subject inputs',JSON.stringify(log.subjectForm.inputs));
console.log('subject tail',log.subjectForm.tail);
log.events=events.filter(e=>e.type!=='reqfailed');
save('05-edit.json',log);
await browser.close();
