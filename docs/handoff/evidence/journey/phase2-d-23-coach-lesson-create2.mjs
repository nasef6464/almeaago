import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-lesson2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
async function scope(page){
  const sels=page.locator('select:visible');
  for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
  await page.waitForTimeout(1200);
  const s2=page.locator('select:visible');
  for(let i=0;i<await s2.count();i++){ const opts=await s2.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('الكمي')&&opts.includes('كل المواد')){ await s2.nth(i).selectOption({label:'الكمي'}); break; } }
  await page.waitForTimeout(3000);
}
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
await clickText(page,/^الدروس$/,true,3000);
await scope(page);
const btn=page.getByRole('button',{name:/إضافة درس جديد/}).first();
console.log('btn disabled?',await btn.isDisabled().catch(()=>null));
console.log('new lesson',await clickText(page,/إضافة درس جديد/,false,3000));
let d=await dump(page); out.form={body:(await bodyText(page)).slice(-4500),inputs:d.inputs,buttons:d.buttons.slice(0,60)};
await dshot(page,'phase2-d-23-coach-lesson-form');
console.log('FORM\n',out.form.body.slice(-3200));
console.log('INPUTS',JSON.stringify(d.inputs,null,1));
console.log('BTNS',d.buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-23-coach-lesson-form.json',{out,events});
await browser.close();
