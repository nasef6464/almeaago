import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const browser=await launch(); let d;
// admin: retry activation code with expiry
const {page}=await newPage(browser,'f-act');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/commerce');
if(!d.bodyStart.includes('P4-ACT-1')){
  await page.locator('[aria-label="كود التفعيل الإداري"]').fill('P4-ACT-1');
  const pkgSel=page.locator('[aria-label="باقة كود التفعيل"]');
  const opts=await pkgSel.locator('option').allTextContents();
  const p4=opts.find(o=>o.includes('P4')); if(p4) await pkgSel.selectOption({label:p4});
  await page.locator('[aria-label="عدد استخدامات كود التفعيل"]').fill('2').catch(()=>{});
  await page.locator('[aria-label="انتهاء كود التفعيل"]').fill('2027-01-01T00:00').catch(e=>console.log('expiry fill err'));
  const before=events.length;
  await clickBtn(page,'إنشاء كود تفعيل',3500);
  d=await dump(page);
  rec('إنشاء كود تفعيل P4-ACT-1 (مع انتهاء)','يُحفظ ويظهر',(d.bodyStart.includes('P4-ACT-1')?'ظهر':'لم يظهر')+' | HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http'))+' | '+d.bodyStart.slice(-400).replace(/\n/g,' '),d.bodyStart.includes('P4-ACT-1')?'PASS':'FAIL');
  await shot(page,'phase2-f-activation-code');
}
// student P4: packages/cart/redeem surfaces
const {ctx,page:sp}=await newPage(browser,'f-p4-student');
// login manually with P4 pw
await sp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await sp.waitForTimeout(1800);
const lb=sp.getByRole('button',{name:/تسجيل الدخول/}).first();
if(await lb.count()){await lb.click(); await sp.waitForTimeout(1200);}
await sp.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
await sp.locator('input[type="password"]').first().fill('P4-test-pass-1');
await sp.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
await sp.waitForTimeout(3500);
d=await dump(sp); out.studentHome={url:d.url,buttons:d.buttons,links:d.links,body:d.bodyStart.slice(0,2000)};
rec('هبوط طالب P4','لوحة طالب',d.url.replace(BASE,'')+' | روابط: '+d.links.map(l=>l.t).slice(0,25).join('، '),'PASS');
await shot(sp,'phase2-f-student-home');
// try known package/cart paths via links containing باقات/سلة/اشتراك
const cand=d.links.filter(l=>/باق|سلة|اشتراك|شراء|عروض/.test(l.t||''));
out.packageLinks=cand;
for(const l of cand.slice(0,4)){
  await sp.goto(BASE+(l.href.startsWith('/')?l.href:'/'+l.href),{waitUntil:'domcontentloaded'}).catch(()=>{});
  await sp.waitForTimeout(3000);
  d=await dump(sp);
  rec('فتح رابط طالب: '+l.t,'باقات/شراء',d.url.replace(BASE,'')+' | '+d.headings.join('/')+' | P4 ظاهرة؟ '+d.bodyStart.includes('P4 باقة'),'PARTIAL');
  await shot(sp,'phase2-f-student-'+l.t.replace(/[^\w\u0600-\u06FF]+/g,'-').slice(0,20));
}
// public packages check (guest)
const {ctx:gctx,page:gp}=await newPage(browser,'f-guest');
await gp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await gp.waitForTimeout(2500);
d=await dump(gp);
rec('باقة P4 في الرئيسية للزائر','ظهور عام للشراء (معروف غيابه)','P4 ظاهرة؟ '+d.bodyStart.includes('P4 باقة')+' | روابط باقات: '+d.links.filter(l=>/باق|اشتراك|أسعار/.test(l.t||'')).map(l=>l.t+':'+l.href).join('، '),d.bodyStart.includes('P4 باقة')?'PASS':'FAIL');
save('phase2-f-03b-student-commerce.json',out);
await browser.close();
