import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-subject');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/taxonomy"]').first().click();
await page.waitForTimeout(2000);
await page.getByRole('button',{name:/SAMAR-TEST.*SAMARTEST/}).first().click();
await page.waitForTimeout(1500);
const existing=(await page.locator('body').innerText()).includes('مادة SAMAR-TEST');
log.subjectExistedBefore=existing;
if(!existing){
  await page.getByRole('button',{name:'إضافة مادة',exact:true}).first().click();
  await page.waitForTimeout(800);
  await page.locator('input[placeholder*="القدرات الكمي"]').fill('مادة SAMAR-TEST');
  await page.locator('input[placeholder*="QUANT"]').fill('SAMARSUBJ');
  await page.getByRole('button',{name:'حفظ المادة',exact:true}).click();
  await page.waitForTimeout(2200);
}
log.afterCreate=(await page.locator('body').innerText()).includes('مادة SAMAR-TEST');
console.log('subject created',log.afterCreate);
await shot(page,'admin-subject-created');
// edit subject: click تعديل near subject (first تعديل exact after creation)
const editBtns=page.getByRole('button',{name:'تعديل',exact:true});
console.log('edit btns',await editBtns.count());
if(await editBtns.count()){
  await editBtns.first().click(); await page.waitForTimeout(900);
  const nameInput=page.locator('input[placeholder*="القدرات الكمي"]');
  if(await nameInput.count()){ await nameInput.fill('مادة SAMAR-TEST المعدّلة'); }
  const saveBtn=page.getByRole('button',{name:/حفظ المادة|حفظ التعديلات|حفظ/}).last();
  await saveBtn.click(); await page.waitForTimeout(2200);
}
log.afterEdit=(await page.locator('body').innerText()).includes('المعدّلة');
console.log('subject edited visible',log.afterEdit);
await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
// reselect path after reload
const pb=page.getByRole('button',{name:/SAMAR-TEST.*SAMARTEST/}).first();
if(await pb.count()){ await pb.click(); await page.waitForTimeout(1500); }
const body=await page.locator('body').innerText();
log.afterReload={path:body.includes('مسار SAMAR-TEST المعدّل'),subject:body.includes('مادة SAMAR-TEST')};
console.log('afterReload',JSON.stringify(log.afterReload));
await shot(page,'admin-subject-after-reload');
log.events=events.filter(e=>e.type!=='reqfailed');
save('06-subject.json',log);
await browser.close();
