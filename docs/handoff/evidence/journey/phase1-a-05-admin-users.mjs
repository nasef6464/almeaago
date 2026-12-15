import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
console.log('users',await clickText(page,/إدارة المستخدمين/)); await page.waitForTimeout(2500);
let d=await dump(page); await shot(page,'phase1-a-05-admin-users');
console.log('URL',d.url); console.log('BTNS',d.buttons.join(' | ')); console.log('INPUTS',JSON.stringify(d.inputs));
console.log('BODY',d.bodyStart.slice(800,3500));
// try add user button if present
for(const re of [/إضافة مستخدم/,/مستخدم جديد/,/إنشاء مستخدم/,/إضافة حساب/]){
  const loc=page.getByRole('button',{name:re}).first();
  if(await loc.count()){ console.log('click add',String(re)); await loc.click(); await page.waitForTimeout(1500); break; }
}
d=await dump(page); await shot(page,'phase1-a-05-add-user-form');
console.log('FORM BTNS',d.buttons.join(' | ')); console.log('FORM INPUTS',JSON.stringify(d.inputs));
const labels=await page.evaluate(()=>[...document.querySelectorAll('label')].map(l=>l.innerText.trim().replace(/\s+/g,' ')).filter(Boolean));
console.log('LABELS',JSON.stringify(labels)); console.log('BODY2 tail',d.bodyStart.slice(-2000));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-05-admin-users.json',{d:brief(d),body:d.bodyStart,labels,events});
await browser.close();
