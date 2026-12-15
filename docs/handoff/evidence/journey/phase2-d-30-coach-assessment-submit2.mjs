import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-exam-submit2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
await page.waitForTimeout(1200);
sels=page.locator('select:visible');
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
await page.waitForTimeout(4000);
console.log('open',await clickText(page,/فتح \/ تعديل/,false,4000));
let body=await bodyText(page); out.editor=body.slice(-3500);
console.log('EDITOR tail\n',body.slice(-2600)); console.log('btns',(await dump(page)).buttons.join(' | '));
console.log('settings tab',await clickText(page,/^الإعدادات$/,true,3000));
body=await bodyText(page); console.log('SETTINGS tail\n',body.slice(-2200)); console.log('btns',(await dump(page)).buttons.join(' | '));
await dshot(page,'phase2-d-30-coach-exam-settings');
console.log('save+review',await clickText(page,/حفظ وإرسال للمراجعة/,false,5000));
body=await bodyText(page); out.after=body.slice(-4000); await dshot(page,'phase2-d-30-coach-exam-submitted');
console.log('AFTER\n',body.slice(-3000));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-30-coach-assessment-submit2.json',{out,events});
await browser.close();
