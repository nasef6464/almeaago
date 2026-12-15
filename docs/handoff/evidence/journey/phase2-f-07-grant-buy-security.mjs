import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE} from './phase2-f-lib.mjs';
import {execSync} from 'node:child_process';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const p4id=JSON.parse(execSync(`node dbq.mjs "select id from users where email='<redacted-email>'"`,{cwd:'/home/hatch/workspace/tools/almeaa-stack/journey'}).toString().trim()).id;
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-grant');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/commerce');
// grant P4 package to P4 user (UUID field; picker missing documented)
await page.locator('[aria-label="معرف المستفيد"]').scrollIntoViewIfNeeded().catch(()=>{}); await page.locator('[aria-label="معرف المستفيد"]').fill(p4id).catch(()=>{});
const prod=page.locator('[aria-label="المنتج الممنوح"]');
const opts=await prod.locator('option').allTextContents();
const p4opt=opts.find(o=>o.includes('P4')); if(p4opt) await prod.selectOption({label:p4opt});
let before=events.length;
await clickBtn(page,'منح الوصول',3500);
d=await dump(page);
rec('منح باقة P4 لمستخدم P4 من الواجهة','استحقاق يُنشأ','HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http'))+' | '+d.bodyStart.slice(-500).replace(/\n/g,' '),'PARTIAL');
await shot(page,'phase2-f-grant');
// grant again (duplicate prevention)
await page.locator('[aria-label="معرف المستفيد"]').fill(p4id).catch(()=>{});
if(p4opt) await prod.selectOption({label:p4opt}).catch(()=>{});
before=events.length;
await clickBtn(page,'منح الوصول',3500);
d=await dump(page);
rec('منح مكرر لنفس المستخدم والباقة','رفض أو عدم ازدواج','HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http'))+' | '+d.bodyStart.slice(-400).replace(/\n/g,' '),'PARTIAL');
// P4 student buy page for a course (discount field?)
const {ctx,page:sp}=await newPage(browser,'f-buy');
await sp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await sp.waitForTimeout(1800);
const lb=sp.getByRole('button',{name:/تسجيل الدخول/}).first();
if(await lb.count()){await lb.click(); await sp.waitForTimeout(1200);}
await sp.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
await sp.locator('input[type="password"]').first().fill('P4-test-pass-1');
await sp.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
await sp.waitForTimeout(3500);
const buy=sp.getByRole('link',{name:'شراء'}).first();
if(await buy.count()){const href=await buy.getAttribute('href'); await sp.goto(BASE+href,{waitUntil:'domcontentloaded'}).catch(()=>{}); await sp.waitForTimeout(3500);}
d=await dump(sp); out.buyPage={url:d.url,headings:d.headings,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart.slice(0,2500)};
rec('صفحة شراء دورة كطالب P4','سعر/كود خصم/دفع تجريبي محلي',d.url.replace(BASE,'')+' | '+d.headings.join('/')+' | مدخلات: '+d.inputs.map(i=>i.ph||i.label).join(',')+' | أزرار: '+d.buttons.slice(0,20).join('|'),'PARTIAL');
await shot(sp,'phase2-f-buy-page');
// security: student direct admin pages
for(const p of ['/admin-dashboard','/admin-dashboard/commerce','/admin-dashboard/users','/admin-dashboard/ai']){
  await sp.goto(BASE+p,{waitUntil:'domcontentloaded'}).catch(()=>{});
  await sp.waitForTimeout(2800);
  d=await dump(sp);
  const blocked=/مخصصة|غير مصرح|لا تملك|Forbidden|صلاحية/.test(d.bodyStart);
  rec('طالب P4 يفتح مباشرة '+p,'حجب عربي واضح',d.url.replace(BASE,'')+' | محجوب؟ '+blocked+' | '+d.bodyStart.slice(0,200).replace(/\n/g,' '),blocked?'PASS':'FAIL');
}
await shot(sp,'phase2-f-student-admin-block');
await ctx.close();
// guest direct dashboard
const {ctx:gctx,page:gp}=await newPage(browser,'f-guest-sec');
await gp.goto(BASE+'/dashboard',{waitUntil:'domcontentloaded'}).catch(()=>{});
await gp.waitForTimeout(3000); d=await dump(gp);
rec('زائر يفتح /dashboard مباشرة','تحويل لدخول/حجب',d.url.replace(BASE,'')+' | '+d.headings.slice(0,3).join('/'),'PARTIAL');
await gctx.close();
save('phase2-f-07-grant-buy-security.json',out);
await browser.close();
