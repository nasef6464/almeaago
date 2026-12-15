import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-bank-member');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(3000);
const d=await dump(page);
log.inputs=d.inputs.filter(i=>i.label&&i.label.includes('تحديد'));
console.log('select inputs',JSON.stringify(log.inputs));
const cbs=page.locator('input[type=checkbox]');
console.log('checkboxes',await cbs.count());
for(let i=0;i<await cbs.count();i++){ console.log(i,await cbs.nth(i).getAttribute('aria-label')); }
await shot(page,'admin-questions-select');
log.events=events.filter(e=>e.type!=='reqfailed');
save('37-bank-member.json',log);
await browser.close();
