import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={};
// public courses
{
 const {ctx,page}=await newPage(browser,'public-course');
 await page.goto(BASE+'/courses',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
 log.publicCourses={url:page.url(),hasDraft:(await page.locator('body').innerText()).includes('دورة SAMAR-TEST'),headings:(await dump(page)).headings,body:(await page.locator('body').innerText()).slice(0,1200)};
 await shot(page,'public-courses-draft');
 await ctx.close();
}
// admin edit/curriculum
const {page}=await newPage(browser,'admin-course-edit');
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2200);
const editBtn=page.getByRole('button',{name:/تعديل \/ المنهج/}).first();
log.editBtnCount=await editBtn.count();
if(await editBtn.count()){ await editBtn.click(); await page.waitForTimeout(2500); }
let d=await dump(page);
log.curriculum={url:d.url,headings:d.headings,buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-2500)};
console.log('curriculum url',d.url); console.log('buttons',JSON.stringify(d.buttons));
console.log('tail',log.curriculum.tail);
await shot(page,'admin-course-curriculum');
log.events=events.filter(e=>e.type!=='reqfailed');
save('12-course.json',log);
await browser.close();
