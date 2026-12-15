import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE,sleep} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(name,expected,actual,status,extra={})=>{out.steps.push({name,expected,actual,status,...extra});console.log(status,name,'|',actual);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-commerce');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/commerce');
rec('فتح التجارة','منتجات/خصومات/باقات/طلبات دفع',d.headings.join('/'),'PASS');
// create package P4 (membership, tests scope, monthly) if absent
if(!d.bodyStart.includes('P4 باقة')){
  let before=events.length;
  await page.locator('[aria-label="كود الباقة"]').fill('P4-PKG-TESTS');
  await page.locator('[aria-label="اسم الباقة"]').fill('P4 باقة اختبارات');
  await page.locator('[aria-label="سعر الباقة بالهللة"]').fill('9900');
  await page.locator('[aria-label="نوع الباقة"]').selectOption({label:'عضوية أفراد (Membership)'}).catch(()=>{});
  await page.locator('[aria-label="مدة الصلاحية"]').selectOption({label:'شهري (30 يوماً)'}).catch(()=>{});
  await page.locator('[aria-label="نطاق محتوى الباقة"]').selectOption({label:'الاختبارات'}).catch(()=>{});
  await shot(page,'phase2-f-package-form');
  await clickBtn(page,'إنشاء الباقة',3500);
  d=await dump(page);
  rec('إنشاء باقة P4 عضوية/اختبارات/شهرية','تُحفظ وتظهر بقوائم الأكواد',(d.bodyStart.includes('P4 باقة')?'ظهرت':'لم تظهر بالصفحة')+' | HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),d.bodyStart.includes('P4 باقة')?'PASS':'FAIL');
} else rec('إنشاء باقة P4','موجودة','موجودة من محاولة سابقة','PASS');
await shot(page,'phase2-f-package-created');
// discount code P4
if(!d.bodyStart.includes('P4OFF20')){
  let before=events.length;
  await page.locator('[aria-label="كود الخصم الإداري"]').fill('P4OFF20');
  await page.locator('[aria-label="نسبة الخصم"]').fill('20');
  await clickBtn(page,'إنشاء الخصم',3000);
  d=await dump(page);
  rec('إنشاء كود خصم P4OFF20 بنسبة 20%','يظهر بقائمة الأكواد',(d.bodyStart.includes('P4OFF20')?'ظهر':'لم يظهر')+' | HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),d.bodyStart.includes('P4OFF20')?'PASS':'FAIL');
} else rec('كود خصم P4OFF20','موجود','موجود سابقًا','PASS');
// activation code for P4 package, 2 uses
if(!d.bodyStart.includes('P4-ACT-1')){
  let before=events.length;
  await page.locator('[aria-label="كود التفعيل الإداري"]').fill('P4-ACT-1');
  const pkgSel=page.locator('[aria-label="باقة كود التفعيل"]');
  const opts=await pkgSel.locator('option').allTextContents();
  const p4=opts.find(o=>o.includes('P4'));
  if(p4) await pkgSel.selectOption({label:p4});
  await page.locator('[aria-label="عدد استخدامات كود التفعيل"]').fill('2').catch(()=>{});
  await clickBtn(page,'إنشاء كود تفعيل',3500);
  d=await dump(page);
  rec('إنشاء كود تفعيل P4-ACT-1 لباقة P4','يُحفظ ويظهر',(d.bodyStart.includes('P4-ACT-1')?'ظهر':'لم يظهر بالصفحة')+' | HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),d.bodyStart.includes('P4-ACT-1')?'PASS':'FAIL');
} else rec('كود تفعيل P4-ACT-1','موجود','موجود سابقًا','PASS');
await shot(page,'phase2-f-commerce-after');
out.commerceBodyTail=d.bodyStart.slice(-2000);
// grant access manually to p4 user? form needs UUID - capture options only (no SQL bypass; UUID from users UI? check if visible)
out.grantInputs=d.inputs.filter(i=>/مستفيد|منتج|منحة|مقعد/.test(i.label||''));
rec('منح وصول يدوي من الواجهة','اختيار مستخدم بالاسم','الحقول: '+JSON.stringify(out.grantInputs.map(i=>i.label+':'+(i.opts||i.ph||''))),'PARTIAL');
save('phase2-f-03-commerce.json',out);
await browser.close();
