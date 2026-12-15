import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE,sleep} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(name,expected,actual,status,extra={})=>{out.steps.push({name,expected,actual,status,...extra});console.log(status,name,'|',actual);};
const P4PW='P4-test-pass-1';
async function tryLogin(browser,email,pw,label){
  const {ctx,page}=await newPage(browser,label);
  await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(1800);
  const b=page.getByRole('button',{name:/تسجيل الدخول/}).first();
  if(await b.count()){await b.click(); await page.waitForTimeout(1200);}
  await page.locator('input[placeholder*="example.com"]').first().fill(email);
  await page.locator('input[type="password"]').first().fill(pw);
  await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
  await page.waitForTimeout(3500);
  const d=await dump(page);
  await ctx.close();
  return d;
}
const browser=await launch(); let d; let before=0;
const {page}=await newPage(browser,'f-identity');
await login(page,'<redacted-email>');
await nav(page,'/admin-dashboard/users');
await page.locator('input[placeholder^="ابحث بالاسم"]').first().fill('<redacted-email>');
await page.waitForTimeout(2500);
let pre=await dump(page);
if(pre.bodyStart.includes('<redacted-email>')){ rec('إنشاء مستخدم P4 طالب من الواجهة','يظهر في القائمة','أُنشئ في محاولة سابقة انهار متصفحها بعد الحفظ؛ موجود بالبحث وDB','PASS'); }
else {
// create P4 user (student)
before=events.length;
await clickBtn(page,'إضافة مستخدم جديد',1500);
await page.locator('input[placeholder="محمد أحمد..."]').fill('P4 مستخدم تجريبي');
await page.locator('input[placeholder="<redacted-email>"]').fill('<redacted-email>');
await page.locator('input[placeholder="لا تقل عن 6 أحرف"]').fill(P4PW);
await clickBtn(page,'إنشاء المستخدم',3000);
d=await dump(page);
const created=d.bodyStart.includes('<redacted-email>')||d.bodyStart.includes('P4 مستخدم');
rec('إنشاء مستخدم P4 طالب من الواجهة','يظهر في القائمة أو رسالة نجاح',(created?'ظهر في الصفحة':'لم يظهر في الصفحة الحالية')+' | أحداث: '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),created?'PASS':'FAIL');
await shot(page,'phase2-f-user-created');
}
// search for him
const search=page.locator('input[placeholder^="ابحث بالاسم"]').first();
await search.fill('<redacted-email>'); await page.waitForTimeout(2500);
d=await dump(page);
rec('بحث عن مستخدم P4 بالبريد','صف واحد مطابق',d.bodyStart.includes('<redacted-email>')?'وجد':'غير موجود',d.bodyStart.includes('<redacted-email>')?'PASS':'FAIL');
out.rowBody=d.bodyStart.slice(-1200); out.rowButtons=d.buttons;
await shot(page,'phase2-f-user-search');
// duplicate email
before=events.length;
await clickBtn(page,'إضافة مستخدم جديد',1500);
await page.locator('input[placeholder="محمد أحمد..."]').fill('P4 مكرر');
await page.locator('input[placeholder="<redacted-email>"]').fill('<redacted-email>');
await page.locator('input[placeholder="لا تقل عن 6 أحرف"]').fill(P4PW);
await clickBtn(page,'إنشاء المستخدم',3000);
d=await dump(page);
const dupEv=evSince(before).filter(e=>e.type==='http');
rec('إنشاء بريد مكرر','رفض برسالة واضحة','أحداث HTTP: '+JSON.stringify(dupEv)+' | ذيل الصفحة: '+d.bodyStart.slice(-400).replace(/\n/g,' '),dupEv.some(e=>e.status>=400)?'PASS':'FAIL');
await clickBtn(page,'إلغاء',1200).catch(()=>{});
// login as P4 (fresh ctx)
let ld=await tryLogin(browser,'<redacted-email>',P4PW,'f-p4-login');
rec('دخول مستخدم P4 الجديد بكلمة سره','لوحة طالب',ld.url.replace(BASE,'')+' | '+ld.headings.slice(0,3).join('/'),/dashboard|student|profile|paths/.test(ld.url)?'PASS':'FAIL');
// wrong password
ld=await tryLogin(browser,'<redacted-email>','wrong-pass-9','f-p4-wrong');
rec('دخول بكلمة سر خاطئة','رفض وبقاء خارج اللوحة',ld.url.replace(BASE,'')+' | '+ld.bodyStart.slice(-300).replace(/\n/g,' '),!/dashboard/.test(ld.url)?'PASS':'FAIL');
// deactivate via نشط toggle in his row (search again first)
await nav(page,'/admin-dashboard/users');
await page.locator('input[placeholder^="ابحث بالاسم"]').first().fill('<redacted-email>');
await page.waitForTimeout(2500);
before=events.length;
const toggle=page.getByRole('button',{name:'نشط',exact:true}).first();
await toggle.click(); await page.waitForTimeout(1500);
d=await dump(page); out.deactivateDialog={buttons:d.buttons,body:d.bodyStart.slice(-600)};
const confirmBtn=page.getByRole('button',{name:/تأكيد|تعطيل|إيقاف|نعم/}).first();
if(await confirmBtn.count()){await confirmBtn.click(); await page.waitForTimeout(2500); d=await dump(page);}
rec('تعطيل حساب P4 من زر الحالة','يصبح متوقفًا','أزرار الآن: '+d.buttons.filter(x=>/نشط|متوقف|معطل/.test(x)).join(',')+' | HTTP: '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),/متوقف|معطل/.test(d.bodyStart)?'PASS':'FAIL');
await shot(page,'phase2-f-user-deactivated');
ld=await tryLogin(browser,'<redacted-email>',P4PW,'f-p4-deact-login');
rec('دخول حساب معطّل','يُرفض',ld.url.replace(BASE,'')+' | '+ld.bodyStart.slice(-300).replace(/\n/g,' '),!/dashboard/.test(ld.url)?'PASS':'FAIL');
// reactivate
await nav(page,'/admin-dashboard/users');
await page.locator('input[placeholder^="ابحث بالاسم"]').first().fill('<redacted-email>');
await page.waitForTimeout(2500);
d=await dump(page);
const reBtn=page.getByRole('button',{name:/متوقف|معطل|تفعيل/}).first();
if(await reBtn.count()){await reBtn.click(); await page.waitForTimeout(1500);
  const c=page.getByRole('button',{name:/تأكيد|تفعيل|نعم/}).first();
  if(await c.count()){await c.click(); await page.waitForTimeout(2500);}}
d=await dump(page);
rec('استعادة/تفعيل حساب P4','يعود نشطًا','أزرار الحالة: '+d.buttons.filter(x=>/نشط|متوقف|معطل/.test(x)).join(','),d.buttons.includes('نشط')?'PASS':'FAIL');
ld=await tryLogin(browser,'<redacted-email>',P4PW,'f-p4-react-login');
rec('دخول P4 بعد الاستعادة','لوحة طالب',ld.url.replace(BASE,''),/dashboard|student|profile|paths/.test(ld.url)?'PASS':'FAIL');
// forgot password UI
const {ctx:ctx2,page:fp}=await newPage(browser,'f-forgot');
await fp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await fp.waitForTimeout(1800);
const lb=fp.getByRole('button',{name:/تسجيل الدخول/}).first();
if(await lb.count()){await lb.click(); await fp.waitForTimeout(1200);}
d=await dump(fp); out.loginModal={buttons:d.buttons,links:d.links,body:d.bodyStart.slice(-900)};
const forgot=fp.getByText(/نسيت|استرداد|إعادة تعيين/).first();
if(await forgot.count()){
  await forgot.click(); await fp.waitForTimeout(1800);
  d=await dump(fp); out.forgotForm={inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(-900)};
  const em=fp.locator('input[placeholder*="example.com"],input[type="email"]').first();
  if(await em.count()) await em.fill('<redacted-email>');
  before=events.length;
  const send=fp.getByRole('button',{name:/إرسال|استرداد|إعادة/}).last();
  if(await send.count()){await send.click(); await fp.waitForTimeout(3500);}
  d=await dump(fp);
  rec('طلب استرداد كلمة سر P4 من الواجهة','رسالة إرسال (والبريد معروف أنه لا يخرج فعليًا)','ذيل: '+d.bodyStart.slice(-400).replace(/\n/g,' ')+' | HTTP: '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),'PARTIAL');
  await shot(fp,'phase2-f-forgot');
} else rec('رابط نسيت كلمة السر في نافذة الدخول','موجود','غير موجود؛ أزرار: '+d.buttons.join('|'),'FAIL');
await ctx2.close();
save('phase2-f-02-identity.json',out);
await browser.close();
