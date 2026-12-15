import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-mock-smart');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,350)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
const main=async()=>{const b=await bodyText(page);const i=b.lastIndexOf('طلباتي');return (i>=0?b.slice(i+6):b);};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
// smart correct select (contains التحصيلي)
await page.locator('a[href="/dashboard?tab=smart-path"]').first().click(); await page.waitForTimeout(4500);
const sels=page.locator('select:visible'); let target=-1;
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('مسار التحصيلي العلمي')) target=i; }
console.log('smart target',target);
if(target>=0){ await sels.nth(target).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(4500); }
out.smart=(await main()).slice(0,4000); await dshot(page,'phase2-d-18-smart-samar');
console.log('SMART\n',out.smart.slice(0,2600));
// mock
await page.locator('a[href="/dashboard?tab=mock-exams"]').first().click(); await page.waitForTimeout(4500);
out.mockTab=(await main()).slice(0,2500); await dshot(page,'phase2-d-18-mock-tab');
console.log('MOCK TAB\n',out.mockTab.slice(0,1600));
console.log('mock start',await clickText(page,/ابدأ المحاكية/,false,5000));
const body=await bodyText(page); out.mockStart={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-18-mock-start');
console.log('MOCK START',page.url(),'\n',body.slice(0,2600));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-18-student-mock-smart.json',{out,events});
await browser.close();
