import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>');
await clickText(page,/تشغيل المدارس/); await clickText(page,'فتح مساحة العمل التشغيلية');
await clickText(page,/الفصول وكشف الطلاب/); await clickText(page,'فصل جديد');
await page.locator('input[placeholder*="أول ثانوي"]').fill('فصل SAMAR-TEST2');
console.log('add class',await clickText(page,'إضافة الفصل')); await page.waitForTimeout(1500);
let d=await dump(page); await shot(page,'p2-admin-class-created');
console.log(d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+1200));
console.log('BTNS',d.buttons.slice(10).join(' | '));
// add student form
console.log('add student btn',await clickText(page,'إضافة طالب'));
d=await dump(page); await shot(page,'p2-admin-student-form');
console.log(d.bodyStart.slice(-1600)); console.log('INPUTS',JSON.stringify(d.inputs));
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-10.json',{d:brief(d),events});
await browser.close();
