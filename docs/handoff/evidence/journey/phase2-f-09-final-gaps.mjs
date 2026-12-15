import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,shot,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a); save('phase2-f-09-final-gaps.json',out);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-gaps');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/commerce');
for(const [code,name,kind,scope] of [['P4-PKG-BUNDLE','P4 باقة حزمة','حزمة محتوى (Bundle)','الدورات'],['P4-PKG-SCHOOL','P4 باقة مدرسة','عقد مدرسة (School)','كل المنصة']]){
  if(d.bodyStart.includes(name)){rec('إنشاء '+name,'موجودة','موجودة سابقًا','PASS'); continue;}
  await page.locator('[aria-label="كود الباقة"]').scrollIntoViewIfNeeded().catch(()=>{});
  await page.locator('[aria-label="كود الباقة"]').fill(code);
  await page.locator('[aria-label="اسم الباقة"]').fill(name);
  await page.locator('[aria-label="سعر الباقة بالهللة"]').fill('19900');
  await page.locator('[aria-label="نوع الباقة"]').selectOption({label:kind}).catch(()=>{});
  await page.locator('[aria-label="نطاق محتوى الباقة"]').selectOption({label:scope}).catch(()=>{});
  await clickBtn(page,'إنشاء الباقة',3500);
  d=await dump(page);
  rec('إنشاء '+name+' ('+kind+')','تُحفظ',d.bodyStart.includes(name)?'ظهرت':'لم تظهر',d.bodyStart.includes(name)?'PASS':'FAIL');
}
await shot(page,'phase2-f-packages-kinds');
// rewards: admin nav search
d=await nav(page,'/admin-dashboard/operations');
rec('بحث مكافآت في مركز العمليات','قسم مكافآت/نقاط','مكافآت ظاهرة؟ '+/مكاف|نقاط/.test(d.bodyStart)+' | '+d.headings.join('/'),'PARTIAL');
// teacher classroom tab
const {ctx:tctx,page:tp}=await newPage(browser,'f-teacher2');
await login(tp,'<redacted-email>');
d=await dump(tp);
const tab=tp.getByRole('button',{name:/حصص|فصل ذكي/}).first();
if(await tab.count()){await tab.click(); await tp.waitForTimeout(3500); d=await dump(tp);
  rec('تبويب حصص المعلم','إطلاق حصة PIN','أزرار: '+d.buttons.slice(0,25).join('|')+' | '+d.bodyStart.slice(-700).replace(/\n/g,' '),'BLOCKED');
  await shot(tp,'phase2-f-teacher-classroom');
} else rec('تبويب حصص المعلم','موجود','أزرار: '+d.buttons.slice(0,25).join('|'),'FAIL');
await tctx.close();
// student achievements/rewards in profile
const {ctx,page:sp}=await newPage(browser,'f-rewards');
await sp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await sp.waitForTimeout(1800);
const lb=sp.getByRole('button',{name:/تسجيل الدخول/}).first();
if(await lb.count()){await lb.click(); await sp.waitForTimeout(1200);}
await sp.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
await sp.locator('input[type="password"]').first().fill('P4-test-pass-1');
await sp.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
await sp.waitForTimeout(3500);
await sp.goto(BASE+'/profile',{waitUntil:'domcontentloaded'}).catch(()=>{});
await sp.waitForTimeout(3000); d=await dump(sp);
rec('مكافآت/إنجازات في ملف الطالب','رصيد نقاط/شارات',/مكاف|نقاط|رصيد/.test(d.bodyStart)?d.bodyStart.split('\n').filter(l=>/مكاف|نقاط|رصيد|إنجاز|شهاد/.test(l)).join(' | ').slice(0,500):'لا ذكر مكافآت/نقاط/رصيد؛ عناوين: '+d.headings.join('/'),'FAIL');
await shot(sp,'phase2-f-student-rewards');
await ctx.close();
save('phase2-f-09-final-gaps.json',out);
await browser.close();
