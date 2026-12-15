import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
for(let a=0;a<3;a++){ try{ await login(page,'<redacted-email>'); break; }catch(e){ await page.waitForTimeout(2000);} }
await page.waitForTimeout(5000);
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(1500);
let d=await dump(page); console.log('LIST',d.bodyStart.slice(d.bodyStart.indexOf('التصفية'),d.bodyStart.indexOf('التصفية')+1200));
await page.locator('input[placeholder*="ابحث بالاسم"]').fill('SCH-LC1-01'); await page.waitForTimeout(1200);
await clickText(page,'فتح مساحة العمل التشغيلية'); await page.waitForTimeout(1800);
const out={};
// director edit dialog
console.log('director edit',await clickText(page,'تعديل',true)); await page.waitForTimeout(1500);
d=await dump(page); await shot(page,'phase1-a-15-director-edit');
console.log('EDIT INPUTS',JSON.stringify(d.inputs)); console.log('EDIT BTNS',d.buttons.slice(-15).join(' | '));
console.log('EDIT BODY tail',d.bodyStart.slice(-1600));
out.directorEdit={inputs:d.inputs,body:d.bodyStart.slice(-2500),buttons:d.buttons};
// close dialog if cancel
await clickText(page,'إلغاء'); await page.waitForTimeout(800);
// community
await clickText(page,/المجتمع المدرسي/); await page.waitForTimeout(1500);
d=await dump(page); await shot(page,'phase1-a-15-community');
console.log('COMMUNITY',d.bodyStart.slice(d.bodyStart.indexOf('المجتمع المدرسي والعلاقات الأكاديمية'),d.bodyStart.indexOf('المجتمع المدرسي والعلاقات الأكاديمية')+1200));
console.log('COMMUNITY BTNS',d.buttons.slice(10).join(' | '));
out.community=d.bodyStart;
// contract values
await clickText(page,/العقد والإعدادات/); await page.waitForTimeout(1800);
d=await dump(page); await shot(page,'phase1-a-15-contract');
const vals=await page.evaluate(()=>[...document.querySelectorAll('input')].filter(i=>i.offsetParent).map(i=>({type:i.type,value:i.value,checked:i.checked})));
console.log('CONTRACT INPUT VALUES',JSON.stringify(vals));
console.log('CONTRACT BODY',d.bodyStart.slice(d.bodyStart.indexOf('إدارة العقود'),d.bodyStart.indexOf('إدارة العقود')+2500));
out.contract={vals,body:d.bodyStart};
// packages generate attempt
await clickText(page,/باقات الوصول والأكواد/); await page.waitForTimeout(1500);
console.log('generate code',await clickText(page,'توليد كود وصول جديد')); await page.waitForTimeout(2200);
d=await dump(page); await shot(page,'phase1-a-15-packages-generate');
console.log('PACKAGES AFTER',d.bodyStart.slice(d.bodyStart.indexOf('باقات الوصول'),d.bodyStart.indexOf('باقات الوصول')+1200));
out.packages=d.bodyStart;
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-15-admin-final.json',{out,events});
await browser.close();
