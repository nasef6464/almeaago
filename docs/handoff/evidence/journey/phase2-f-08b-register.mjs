import {launch,newPage,save} from './lib.mjs';
import {shot,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a); save('phase2-f-08b-register.json',out);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-reg');
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
const link=page.getByRole('link',{name:/ابدأ التدريب مجانًا/}).first();
console.log('link count',await link.count(), await link.getAttribute('href').catch(()=>null));
if(await link.count()){await link.click().catch(async()=>{await page.goto(BASE+await link.getAttribute('href'),{waitUntil:'domcontentloaded'});}); await page.waitForTimeout(3000);}
d=await dump(page); out.afterStart={url:d.url,inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(-1500)};
rec('رابط ابدأ التدريب مجانًا','نموذج تسجيل',d.url.replace(BASE,'')+' | مدخلات: '+d.inputs.map(i=>i.ph||i.label||i.type).join(',').slice(0,350)+' | أزرار: '+d.buttons.slice(0,15).join('|'),'PARTIAL');
await shot(page,'phase2-f-register-form');
// try register tab inside login modal if present
const tab=page.getByText(/حساب جديد|إنشاء حساب|سجل الآن|ليس لديك حساب/).first();
if(await tab.count() && await tab.isVisible().catch(()=>false)){await tab.click(); await page.waitForTimeout(2000); d=await dump(page);
  out.regTab={inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(-1200)};
  rec('تبويب إنشاء حساب','نموذج تسجيل','مدخلات: '+d.inputs.map(i=>i.ph||i.label||i.type).join(',').slice(0,350),'PARTIAL');
  await shot(page,'phase2-f-register-tab');
}
const em=page.locator('input[type="email"]:visible,input[placeholder*="example.com"]:visible').first();
if(await em.count()){
  const texts=page.locator('input[type="text"]:visible');
  if(await texts.count()) await texts.first().fill('P4 مسجل عام').catch(()=>{});
  await em.fill('<redacted-email>');
  const pw=page.locator('input[type="password"]:visible').first();
  if(await pw.count()) await pw.fill('P4-test-pass-1');
  const submit=page.getByRole('button',{name:/إنشاء الحساب|إنشاء حساب|تسجيل الحساب|سجل/}).last();
  if(await submit.count()){await submit.click(); await page.waitForTimeout(4500);}
  d=await dump(page);
  rec('تسجيل عام P4','حساب يُنشأ ويدخل أو يُطلب تأكيد',d.url.replace(BASE,'')+' | '+d.bodyStart.slice(-500).replace(/\n/g,' '),'PARTIAL');
  await shot(page,'phase2-f-register-done');
}
save('phase2-f-08b-register.json',out);
await browser.close();
