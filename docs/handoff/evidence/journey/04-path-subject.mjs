import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-path');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/taxonomy"]').first().click();
await page.waitForTimeout(2000);
await page.getByRole('button',{name:/إضافة مسار جديد/}).first().click();
await page.waitForTimeout(800);
await page.getByLabel('اسم المسار الجديد').fill('مسار SAMAR-TEST التجريبي');
await page.getByLabel('كود المسار الجديد').fill('SAMARTEST');
const cbs=page.locator('input[type=checkbox]');
for(let i=0;i<await cbs.count();i++){ if(!(await cbs.nth(i).isChecked())) await cbs.nth(i).check().catch(()=>{}); }
await page.locator('textarea').last().fill('وصف مسار SAMAR-TEST للتحقق من الانعكاس');
await shot(page,'admin-path-filled');
await page.getByRole('button',{name:'إنشاء المسار',exact:true}).click();
await page.waitForTimeout(2500);
let d=await dump(page); log.afterCreate={url:d.url,hasPath:d.bodyStart.includes('SAMAR-TEST')|| (await page.locator('body').innerText()).includes('SAMAR-TEST'),body:(await page.locator('body').innerText()).slice(0,600)};
await shot(page,'admin-path-created');
console.log('created hasPath',log.afterCreate.hasPath);
// reload persistence
await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
log.afterReload={hasPath:(await page.locator('body').innerText()).includes('SAMAR-TEST'),url:page.url()};
console.log('afterReload',JSON.stringify(log.afterReload));
// select the new path in tree
const pathBtn=page.getByRole('button',{name:/SAMAR-TEST/}).first();
if(await pathBtn.count()){ await pathBtn.click(); await page.waitForTimeout(1800); }
d=await dump(page); log.selected={headings:d.headings,buttons:d.buttons.slice(0,40)};
await shot(page,'admin-path-selected');
console.log('selected buttons',JSON.stringify(d.buttons.slice(0,40)));
// edit path
const editBtn=page.getByRole('button',{name:'تعديل المسار',exact:true}).first();
if(await editBtn.count()){
  await editBtn.click(); await page.waitForTimeout(1000);
  const ef=await dump(page); log.editForm={inputs:ef.inputs,buttons:ef.buttons.slice(-15),bodyTail:(await page.locator('body').innerText()).slice(-900)};
  await shot(page,'admin-path-edit-form');
  console.log('edit inputs',JSON.stringify(ef.inputs.slice(-8)));
  console.log('edit tail',log.editForm.bodyTail);
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('04-path.json',log);
await browser.close();
