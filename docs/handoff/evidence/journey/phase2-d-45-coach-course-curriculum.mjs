import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-curriculum');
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
console.log('row',await row.count());
const edit=row.locator('button').filter({hasText:/تعديل/}).first();
if(await edit.count()){ await edit.click(); await page.waitForTimeout(4000); }
let body=await bodyText(page); out.editor={tail:body.slice(-5000),buttons:(await dump(page)).buttons.slice(0,70),inputs:(await dump(page)).inputs.slice(0,40)};
await dshot(page,'phase2-d-45-coach-course-editor');
console.log('EDITOR tail\n',body.slice(-4200));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
console.log('inputs',JSON.stringify(out.editor.inputs));
out.calls=calls; console.log('CALLS',JSON.stringify(calls));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-45-coach-course-curriculum.json',{out,events});
await browser.close();
