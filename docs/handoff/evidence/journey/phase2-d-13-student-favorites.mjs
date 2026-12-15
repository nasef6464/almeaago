import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-fav');
const out={steps:[]};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.locator('a[href="/dashboard?tab=favorites"]').first().click(); await page.waitForTimeout(3500);
// find select containing 'اختر المسار'
const sels=page.locator('select:visible'); let target=-1;
for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('اختر المسار')) target=i; }
console.log('target select',target,'of',await sels.count());
if(target>=0){ await sels.nth(target).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(4000); }
let body=await bodyText(page); out.favorites={url:page.url(),tail:body.slice(-4000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-13-favorites');
console.log('FAVORITES\n',body.slice(-3200));
console.log('has Q1',body.includes('سؤال SAMAR-TEST الأول'));
// also أخطأت فيها tab
console.log('errors tab',await clickText(page,/أخطأت فيها/,false,3500));
body=await bodyText(page); out.errorsTab=body.slice(-3000); await dshot(page,'phase2-d-13-errors');
console.log('ERRORS TAB\n',body.slice(-2400));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-13-student-favorites.json',{out,events});
await browser.close();
