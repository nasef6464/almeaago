import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-link-lesson');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
const row=page.locator('tr').filter({hasText:'دورة P2 من المدرب'}).first();
await row.locator('button').filter({hasText:/تعديل/}).first().click(); await page.waitForTimeout(4000);
console.log('add section',await clickText(page,/إضافة قسم/,false,3000));
let body=await bodyText(page); out.sectionForm={tail:body.slice(-3500),inputs:(await dump(page)).inputs.slice(0,30),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-46-section-form');
console.log('SECTION FORM\n',body.slice(-2800));
console.log('inputs',JSON.stringify(out.sectionForm.inputs));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// fill section name if input appears
const nameIn=page.locator('input[placeholder*="قسم"],input[placeholder*="اسم"]').first();
if(await nameIn.count()) await nameIn.fill('قسم P2 الأول').catch(()=>{});
console.log('save section',await clickText(page,/حفظ القسم|إضافة القسم|حفظ/,false,4000));
body=await bodyText(page); out.afterSection=body.slice(-4000); await dshot(page,'phase2-d-46-section-saved');
console.log('AFTER SECTION\n',body.slice(-3200));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// search lesson
const search=page.locator('input[placeholder*="اسم درس"]').first();
if(await search.count()){ await search.fill('درس P2'); await page.waitForTimeout(3500); }
body=await bodyText(page); out.search=body.slice(-4000); await dshot(page,'phase2-d-46-lesson-search');
console.log('SEARCH\n',body.slice(-3200));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-46-coach-course-link-lesson.json',{out,events});
await browser.close();
