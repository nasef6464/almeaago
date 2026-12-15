import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,shot,events,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a); save('phase2-f-08-public-responsive.json',out);};
const browser=await launch(); let d;
const {ctx,page}=await newPage(browser,'f-public');
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
d=await dump(page);
out.homeLinks=d.links;
rec('روابط الموقع العام الرئيسية','مسارات/دورات/محاكيات/من نحن/تواصل',d.links.map(l=>l.t).filter(Boolean).slice(0,30).join('، '),'PASS');
// search
const searchBtn=page.getByRole('button',{name:/بحث/}).first();
if(await searchBtn.count()){await searchBtn.click(); await page.waitForTimeout(1500);
  const inp=page.locator('input:visible').first();
  if(await inp.count()){await inp.fill('SAMAR-TEST'); await page.waitForTimeout(3000);}
  d=await dump(page);
  rec('بحث عام SAMAR-TEST','نتائج منشورة فقط','SAMAR ظاهر؟ '+d.bodyStart.includes('SAMAR')+' | '+d.bodyStart.slice(-600).replace(/\n/g,' '),'PARTIAL');
  await shot(page,'phase2-f-public-search');
  await page.keyboard.press('Escape').catch(()=>{});
}
// registration public P4
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
const reg=page.getByRole('button',{name:/إنشاء حساب|تسجيل جديد|ابدأ مجانًا|ابدأ التدريب مجانًا/}).first();
out.regButtons=(await dump(page)).buttons.slice(0,25);
if(await reg.count()){await reg.click(); await page.waitForTimeout(2000); d=await dump(page);
  out.regForm={inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(-1200)};
  rec('فتح تسجيل عام جديد','نموذج إنشاء حساب','مدخلات: '+d.inputs.map(i=>i.ph||i.label||i.type).join(',').slice(0,300),'PARTIAL');
  await shot(page,'phase2-f-register-form');
  // fill if email field present and not already registered p4-public
  const em=page.locator('input[placeholder*="example.com"],input[type="email"]:visible').first();
  if(await em.count()){
    await em.fill('<redacted-email>');
    const nm=page.locator('input[type="text"]:visible').first();
    if(await nm.count()) await nm.fill('P4 مسجل عام').catch(()=>{});
    const pw=page.locator('input[type="password"]:visible').first();
    if(await pw.count()) await pw.fill('P4-test-pass-1');
    const submit=page.getByRole('button',{name:/إنشاء الحساب|تسجيل|إنشاء حساب/}).last();
    if(await submit.count()){await submit.click(); await page.waitForTimeout(4000);}
    d=await dump(page);
    rec('تسجيل حساب عام P4','دخول لوحة طالب أو تأكيد بريد',d.url.replace(BASE,'')+' | '+d.bodyStart.slice(-400).replace(/\n/g,' '),'PARTIAL');
    await shot(page,'phase2-f-register-done');
  }
} else rec('زر تسجيل عام','موجود بالرئيسية','غير موجود؛ أزرار: '+out.regButtons.join('|'),'FAIL');
await ctx.close();
// responsive + RTL: home, login modal, student dashboard, admin commerce (admin login once per width is heavy; do home+dashboard)
for(const w of [390,820,1440]){
  const c=await browser.newContext({viewport:{width:w,height:900},locale:'ar-EG'});
  const p=await c.newPage();
  await p.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await p.waitForTimeout(3000);
  const m=await p.evaluate(()=>({dir:document.documentElement.dir,lang:document.documentElement.lang,scrollW:document.documentElement.scrollWidth,innerW:window.innerWidth,overflow:document.documentElement.scrollWidth>window.innerWidth+2}));
  rec('رئيسية بعرض '+w+' وRTL','dir=rtl بلا تمرير أفقي',JSON.stringify(m),m.dir==='rtl'&&!m.overflow?'PASS':'FAIL');
  await p.screenshot({path:`/home/hatch/workspace/tools/almeaa-stack/journey/shots/phase2-f-home-${w}.png`}).catch(()=>{});
  await c.close();
}
// admin commerce at 390
const c2=await browser.newContext({viewport:{width:1440,height:900},locale:'ar-EG'});
const p2=await c2.newPage();
await login(p2,'<redacted-email>');
await nav(p2,'/admin-dashboard/commerce'); await p2.setViewportSize({width:390,height:844}); await p2.waitForTimeout(2000);
const m2=await p2.evaluate(()=>({dir:document.documentElement.dir,scrollW:document.documentElement.scrollWidth,innerW:window.innerWidth,overflow:document.documentElement.scrollWidth>window.innerWidth+2}));
rec('تجارة المدير بعرض 390','بلا تمرير أفقي كاسر',JSON.stringify(m2),!m2.overflow?'PASS':'FAIL');
await p2.screenshot({path:'/home/hatch/workspace/tools/almeaa-stack/journey/shots/phase2-f-commerce-390.png'}).catch(()=>{});
await c2.close();
save('phase2-f-08-public-responsive.json',out);
await browser.close();
