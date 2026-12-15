import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-publish2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
console.log('open',await clickText(page,/فتح \/ تعديل/,false,4000));
let body=await bodyText(page); out.editor={tail:body.slice(-3500),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-32-admin-exam-editor-approved');
console.log('EDITOR tail\n',body.slice(-2800));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// publish-like button
const pub=page.locator('button').filter({hasText:/نشر/}).first();
console.log('publish-like',await pub.count(), await pub.count()?await pub.innerText():'');
if(await pub.count()){ await pub.click(); await page.waitForTimeout(4500); }
body=await bodyText(page); out.afterPublish={tail:body.slice(-4000),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-32-admin-exam-published');
console.log('AFTER PUBLISH\n',body.slice(-3000));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-32-admin-publish2.json',{out,events});
await browser.close();
