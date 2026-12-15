import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const PW='Almeaa@2026';
const browser=await launch(); const {page}=await newPage(browser,'admin');
for(let a=0;a<3;a++){ try{ await login(page,'<redacted-email>'); break; }catch(e){ await page.waitForTimeout(2000);} }
await page.waitForTimeout(5000);
const out={};
async function createUser(name,email,role){
  await clickText(page,/إدارة المستخدمين/); await page.waitForTimeout(1800);
  await clickText(page,'إضافة مستخدم جديد'); await page.waitForTimeout(600);
  await page.locator('input[placeholder*="محمد أحمد"]').fill(name);
  await page.locator('input[placeholder="<redacted-email>"]').fill(email);
  await page.locator('input[type=password]').fill(PW);
  const sels=page.locator('select'); await sels.nth(await sels.count()-1).selectOption({label:role});
  await clickText(page,'إنشاء المستخدم'); await page.waitForTimeout(2200);
  console.log('created user',email);
}
await createUser('مدير مدرسة LC1B التجريبي','<redacted-email>','مدير مدرسة');
await createUser('طالب LC1B التجريبي','<redacted-email>','طالب');
// school LC1B
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(1800);
await clickText(page,'إضافة مدرسة جديدة'); await page.waitForTimeout(600);
await page.locator('input[placeholder*="دار العلوم"]').fill('مدرسة LC1B التجريبية');
await page.locator('input[placeholder*="SCH-DAR"]').fill('SCH-LC1B-01');
await shot(page,'phase1-a-13-lc1b-step1');
await clickText(page,'التالي'); await page.waitForTimeout(900);
console.log('basic pkg',await clickText(page,/باقة التأسيس/)); await page.waitForTimeout(700);
const checked=await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].map(c=>c.checked));
out.basicChecked=checked; console.log('basic modules checked',JSON.stringify(checked));
await shot(page,'phase1-a-13-lc1b-step2');
await clickText(page,'التالي'); await page.waitForTimeout(900);
const dirSel=page.locator('select').last();
const opts=await dirSel.locator('option').allInnerTexts(); console.log('director opts',JSON.stringify(opts)); out.directorOpts=opts;
const m=opts.find(o=>o.includes('lc1b-director')); if(m) await dirSel.selectOption({label:m});
await clickText(page,'التالي'); await page.waitForTimeout(900);
// initial class via textarea
await page.locator('textarea').last().fill('فصل LC1B-أ');
await shot(page,'phase1-a-13-lc1b-step4');
console.log('submit',await clickText(page,'إنشاء المدرسة وتجهيز مساحة العمل')); await page.waitForTimeout(4000);
let d=await dump(page); await shot(page,'phase1-a-13-lc1b-created');
console.log('LC1B WS',d.bodyStart.slice(d.bodyStart.indexOf('العودة لمحفظة'),d.bodyStart.indexOf('العودة لمحفظة')+1400));
out.ws=d.bodyStart;
// add student to initial class
await clickText(page,/الفصول وكشف الطلاب/); await page.waitForTimeout(1500);
d=await dump(page); console.log('CLASSES TAB',d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+800));
await clickText(page,'إضافة طالب'); await page.waitForTimeout(800);
await page.locator('input[placeholder*="خالد"]').fill('طالب LC1B التجريبي');
await page.locator('input[type=email]').last().fill('<redacted-email>');
const sels=page.locator('select');
for(let i=0;i<await sels.count();i++){ const o=await sels.nth(i).locator('option').allInnerTexts(); console.log('sel',i,JSON.stringify(o)); const mm=o.find(x=>x.includes('LC1B')); if(mm) await sels.nth(i).selectOption({label:mm}); }
await clickText(page,'تسجيل الطالب'); await page.waitForTimeout(2600);
d=await dump(page); await shot(page,'phase1-a-13-lc1b-roster');
console.log('ROSTER',d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+900));
out.roster=d.bodyStart;
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-13-lc1b-create.json',{out,events});
await browser.close();
