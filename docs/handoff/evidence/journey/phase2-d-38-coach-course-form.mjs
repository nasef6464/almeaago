import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-course');
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(3500);
console.log('new course',await clickText(page,/إنشاء دورة جديدة/,false,3500));
let body=await bodyText(page); out.form={tail:body.slice(-5000),inputs:(await dump(page)).inputs.slice(0,40),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-38-coach-course-form');
console.log('FORM tail\n',body.slice(-4200));
console.log('inputs',JSON.stringify(out.form.inputs,null,1));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-38-coach-course-form.json',{out,events});
await browser.close();
