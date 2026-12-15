import {launch,newPage,save} from './lib.mjs';
import {shot,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a); save('phase2-f-08c-register-join-cart.json',out);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-reg2');
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
await page.getByRole('button',{name:/تسجيل الدخول/}).first().click(); await page.waitForTimeout(1500);
await page.getByRole('button',{name:/إنشاء حساب جديد/}).first().click(); await page.waitForTimeout(2000);
d=await dump(page); out.regForm={inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(-1500)};
rec('نموذج إنشاء حساب من نافذة الدخول','حقول تسجيل','مدخلات: '+d.inputs.map(i=>i.ph||i.label||i.type).join(',').slice(0,400),'PARTIAL');
await shot(page,'phase2-f-register-form');
const em=page.locator('input[type="email"]:visible,input[placeholder*="example.com"]:visible').first();
if(await em.count()){
  const texts=page.locator('input[type="text"]:visible');
  for(let i=0;i<Math.min(await texts.count(),2);i++) await texts.nth(i).fill(i===0?'P4 مسجل عام':'P4').catch(()=>{});
  await em.fill('<redacted-email>');
  const pws=page.locator('input[type="password"]:visible');
  for(let i=0;i<await pws.count();i++) await pws.nth(i).fill('P4-test-pass-1');
  const checks=page.locator('input[type="checkbox"]:visible');
  for(let i=0;i<await checks.count();i++) await checks.nth(i).check().catch(()=>{});
  const submit=page.getByRole('button',{name:'إنشاء حساب جديد',exact:true}).last();
  await submit.click(); await page.waitForTimeout(5000);
  d=await dump(page);
  rec('تسجيل عام P4 فعلي','حساب جديد + دخول/تأكيد',d.url.replace(BASE,'')+' | '+d.bodyStart.slice(-500).replace(/\n/g,' '),'PARTIAL');
  await shot(page,'phase2-f-register-done');
}
// classroom join public
const {ctx:jctx,page:jp}=await newPage(browser,'f-join');
await jp.goto(BASE+'/classroom/join',{waitUntil:'domcontentloaded'}).catch(()=>{});
await jp.waitForTimeout(3500); d=await dump(jp);
out.joinPage={url:d.url,inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(0,1500)};
rec('صفحة انضمام فصل ذكي عامة','إدخال PIN/رمز حصة',d.url.replace(BASE,'')+' | '+d.headings.join('/')+' | مدخلات: '+d.inputs.map(i=>i.ph||i.label).join(',').slice(0,250),'PARTIAL');
await shot(jp,'phase2-f-classroom-join');
const pin=jp.locator('input:visible').first();
if(await pin.count()){await pin.fill('000000'); const b=jp.getByRole('button',{name:/انضمام|دخول|تأكيد/}).first();
  if(await b.count()){await b.click(); await jp.waitForTimeout(3500); d=await dump(jp);
    rec('انضمام بـPIN غير صالح','رفض عربي واضح',d.bodyStart.slice(-500).replace(/\n/g,' '),'PARTIAL');}}
await jctx.close();
// cart guest
const {ctx:cctx,page:cp}=await newPage(browser,'f-cart');
await cp.goto(BASE+'/cart',{waitUntil:'domcontentloaded'}).catch(()=>{});
await cp.waitForTimeout(3500); d=await dump(cp);
rec('سلة الزائر /cart','سلة فارغة/دعوة دخول',d.url.replace(BASE,'')+' | '+d.headings.join('/')+' | '+d.bodyStart.slice(-400).replace(/\n/g,' '),'PARTIAL');
await shot(cp,'phase2-f-cart');
await cctx.close();
save('phase2-f-08c-register-join-cart.json',out);
await browser.close();
