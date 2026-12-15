import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-bank-save');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(2600);
await page.getByRole('button',{name:/إدارة البنوك/}).click();
await page.waitForTimeout(1000);
await page.getByLabel('اختر المسار لإدارة البنوك').selectOption({label:'مسار SAMAR-TEST المعدّل'});
await page.waitForTimeout(700);
await page.getByLabel('اختر المادة لإدارة البنوك').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
await page.waitForTimeout(1600);
let body=await page.locator('body').innerText();
if(!body.includes('بنك SAMAR-TEST')){
  const inputs=page.locator('input');
  await inputs.nth(0).fill('بنك SAMAR-TEST');
  const cbs=page.locator('input[type=checkbox]');
  for(let i=0;i<Math.min(5,await cbs.count());i++){ if(!(await cbs.nth(i).isChecked())) await cbs.nth(i).check().catch(()=>{}); }
  await page.getByRole('button',{name:'حفظ البنك',exact:true}).click();
  await page.waitForTimeout(2600);
}
body=await page.locator('body').innerText();
log.bankSaved=body.includes('بنك SAMAR-TEST');
console.log('bankSaved',log.bankSaved);
console.log('calls',JSON.stringify(log.calls));
await shot(page,'admin-bank-saved');
// new question form
await page.getByRole('button',{name:'سؤال جديد',exact:true}).click();
await page.waitForTimeout(2000);
const d=await dump(page);
log.qForm={inputs:d.inputs,buttons:d.buttons,body:(await page.locator('body').innerText()).slice(-3500)};
console.log('q buttons',JSON.stringify(d.buttons));
console.log('q inputs',JSON.stringify(d.inputs));
console.log('q body tail',log.qForm.body);
await shot(page,'admin-question-form');
log.events=events.filter(e=>e.type!=='reqfailed');
save('32-bank-question.json',log);
await browser.close();
