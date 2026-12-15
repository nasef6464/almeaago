import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(2000);
let d=await dump(page); console.log('LIST BODY',d.bodyStart.slice(d.bodyStart.indexOf('التصفية')));
// open LC1 workspace: buttons فتح مساحة... nth matching card order - search first
await page.locator('input[placeholder*="ابحث بالاسم"]').fill('SCH-LC1-01'); await page.waitForTimeout(1500);
d=await dump(page); await shot(page,'phase1-a-07-school-list-lc1'); console.log('FILTERED',d.bodyStart.slice(d.bodyStart.indexOf('التصفية')));
console.log('open ws',await clickText(page,'فتح مساحة العمل التشغيلية')); await page.waitForTimeout(2000);
// rename
console.log('rename btn',await clickText(page,'تعديل الاسم')); await page.waitForTimeout(1000);
d=await dump(page); await shot(page,'phase1-a-07-rename-form');
console.log('RENAME INPUTS',JSON.stringify(d.inputs)); console.log('RENAME BTNS',d.buttons.join(' | ')); console.log('RENAME BODY tail',d.bodyStart.slice(-1200));
const nameInput=page.locator('input[value="الرياض"]').first();
if(await nameInput.count()){ await nameInput.fill('مدرسة LC1 التجريبية'); console.log('filled rename'); }
else { // last text input
  const ti=page.locator('input[type=text]'); console.log('text inputs',await ti.count()); await ti.last().fill('مدرسة LC1 التجريبية');
}
for(const re of [/حفظ/,/تأكيد/,/تعديل الاسم/]){ const b=page.getByRole('button',{name:re}).last(); if(await b.count()){ console.log('save click',String(re)); await b.click(); break; } }
await page.waitForTimeout(2500);
d=await dump(page); await shot(page,'phase1-a-07-renamed');
console.log('AFTER RENAME contains LC1 name?',d.bodyStart.includes('مدرسة LC1 التجريبية')); console.log(d.bodyStart.slice(500,1600));
// workspace tabs tour
const tabs=['🏫 الفصول وكشف الطلاب','📦 باقات الوصول والأكواد','👥 المجتمع المدرسي والعلاقات','📥 الاستيراد الجماعي','📊 تقارير التسليم والجاهزية','⚙️ العقد والإعدادات'];
const out={};
for(const t of tabs){
  console.log('TAB',t,await clickText(page,t)); await page.waitForTimeout(1800);
  d=await dump(page); const slug=t.replace(/[^a-zA-Z0-9]+/g,'');
  await shot(page,'phase1-a-07-tab-'+tabs.indexOf(t));
  const body=d.bodyStart.slice(d.bodyStart.indexOf('العودة لمحفظة المدارس'));
  console.log('---',t,'BTNS',d.buttons.slice(4).join(' | '));
  console.log('INPUTS',JSON.stringify(d.inputs));
  console.log('BODY',body.slice(0,2200));
  out[t]={buttons:d.buttons,inputs:d.inputs,body:body.slice(0,4000)};
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-07-rename-tabs.json',{out,events});
await browser.close();
