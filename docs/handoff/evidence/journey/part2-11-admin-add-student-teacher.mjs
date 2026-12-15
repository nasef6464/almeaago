import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>');
await clickText(page,/تشغيل المدارس/); await clickText(page,'فتح مساحة العمل التشغيلية');
await clickText(page,/الفصول وكشف الطلاب/); await clickText(page,'إضافة طالب');
await page.locator('input[placeholder*="خالد"]').fill('طالب SAMAR-TEST2 التجريبي');
await page.locator('input[type=email]').fill('<redacted-email>');
console.log('register',await clickText(page,'تسجيل الطالب')); await page.waitForTimeout(2000);
let d=await dump(page); await shot(page,'p2-admin-student-added');
console.log(d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+1000));
console.log('toast area',d.bodyStart.slice(0,200));
// community for teacher assignment
await clickText(page,/المجتمع المدرسي/);
d=await dump(page); await shot(page,'p2-admin-community-after-class');
console.log(d.bodyStart.slice(d.bodyStart.indexOf('المجتمع المدرسي والعلاقات الأكاديمية'),d.bodyStart.indexOf('المجتمع المدرسي والعلاقات الأكاديمية')+1800));
console.log('BTNS',d.buttons.slice(10).join(' | ')); console.log('INPUTS',JSON.stringify(d.inputs));
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-11.json',{d:brief(d),events});
await browser.close();
