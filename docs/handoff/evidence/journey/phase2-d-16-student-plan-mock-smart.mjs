import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-plan-mock');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,350)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
const main=async()=>{const b=await bodyText(page);const i=b.lastIndexOf('طلباتي');return (i>=0?b.slice(i+6):b);};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
// journey longer
console.log('journey click',await clickText(page,/رحلتي التعليمية/,false,7000));
out.journey=(await main()).slice(0,3000); await dshot(page,'phase2-d-16-journey');
console.log('JOURNEY\n',out.journey.slice(0,1800));
// smart path select SAMAR
await page.locator('a[href="/dashboard?tab=smart-path"]').first().click(); await page.waitForTimeout(4000);
let sels=page.locator('select:visible'); console.log('smart selects',await sels.count());
for(let i=0;i<await sels.count();i++) console.log(' sel',i,await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)));
if(await sels.count()){ await sels.first().selectOption({label:'مسار SAMAR-TEST المعدّل'}).catch(e=>console.log('sel err',String(e).slice(0,120))); await page.waitForTimeout(4000); }
out.smart=(await main()).slice(0,3500); await dshot(page,'phase2-d-16-smart-samar');
console.log('SMART SAMAR\n',out.smart.slice(0,2200));
// plan create for SAMAR
await page.locator('a[href="/dashboard?tab=plan"]').first().click(); await page.waitForTimeout(4000);
console.log('plan samar btn',await clickText(page,/خطة مسار SAMAR-TEST/,false,3500));
let body=await main(); out.planForm=body.slice(0,3000); await dshot(page,'phase2-d-16-plan-form');
console.log('PLAN FORM\n',body.slice(0,2000));
const d=await dump(page); console.log('inputs',JSON.stringify(d.inputs.slice(0,25)));
// fill name input (first text input in main area)
const nameInput=page.locator('input[placeholder*="خطة"],input[placeholder*="اسم"]').first();
if(await nameInput.count()) await nameInput.fill('خطة P2 التجريبية').catch(e=>console.log('name fill err',String(e).slice(0,120)));
// check subject checkbox/label مادة SAMAR
console.log('subject check',await clickText(page,/مادة SAMAR-TEST المعدّلة/,false,1500));
await dshot(page,'phase2-d-16-plan-filled');
console.log('create plan',await clickText(page,/إنشاء الخطة الدراسية/,false,5000));
body=await main(); out.planAfter=body.slice(0,4000); await dshot(page,'phase2-d-16-plan-after');
console.log('PLAN AFTER\n',body.slice(0,2800));
step('plan-create',calls.some(c=>c.url.includes('study-plan')&&c.s<300),JSON.stringify(calls.filter(c=>c.url.includes('plan'))));
// mock start
await page.locator('a[href="/dashboard?tab=mock-exams"]').first().click(); await page.waitForTimeout(4000);
console.log('mock start',await clickText(page,/ابدأ المحاكية/,false,4500));
body=await bodyText(page); out.mock={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-16-mock-start');
console.log('MOCK',page.url(),'\n',body.slice(0,2200));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-16-student-plan-mock-smart.json',{out,events});
await browser.close();
