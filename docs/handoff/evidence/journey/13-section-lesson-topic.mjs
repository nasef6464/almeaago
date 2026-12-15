import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-lesson');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2200);
await page.getByRole('button',{name:/تعديل \/ المنهج/}).first().click();
await page.waitForTimeout(2000);
await page.getByRole('button',{name:'إضافة قسم',exact:true}).click();
await page.waitForTimeout(1000);
let d=await dump(page);
log.sectionForm={inputs:d.inputs,buttons:d.buttons,tail:(await page.locator('body').innerText()).slice(-1200)};
console.log('section inputs',JSON.stringify(d.inputs)); console.log('section tail',log.sectionForm.tail);
await shot(page,'admin-section-form');
// fill first text input in dialog area if present
const txtInputs=page.locator('input[type=text]:visible');
console.log('visible text inputs',await txtInputs.count());
for(let i=0;i<await txtInputs.count();i++){ console.log(i,await txtInputs.nth(i).getAttribute('placeholder')); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('13-section.json',log);
await browser.close();
