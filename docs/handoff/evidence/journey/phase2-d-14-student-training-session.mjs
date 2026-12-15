import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-train-session');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.locator('a[href="/dashboard?tab=favorites"]').first().click(); await page.waitForTimeout(3500);
const sels=page.locator('select:visible'); let target=-1;
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('اختر المسار')) target=i; }
if(target>=0){ await sels.nth(target).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(4000); }
console.log('train btn',await clickText(page,/تدرّب على هذه الأسئلة/,false,4500));
let body=await bodyText(page); out.session={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-14-training-session');
console.log('SESSION',page.url(),'\n',body.slice(0,2800));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// answer ب5 if present
const opt=page.locator('button').filter({hasText:/^ب5$/}).first();
console.log('opt ب5',await opt.count());
if(await opt.count()){ await opt.click(); await page.waitForTimeout(3000); }
body=await bodyText(page); out.afterAnswer={body:body.slice(0,3500),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-14-training-answered');
console.log('AFTER ANSWER\n',body.slice(0,2800));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-14-student-training-session.json',{out,events});
await browser.close();
