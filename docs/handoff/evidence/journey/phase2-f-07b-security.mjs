import {launch,newPage,save} from './lib.mjs';
import {shot,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const browser=await launch(); let d;
const {ctx,page:sp}=await newPage(browser,'f-sec2');
await sp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await sp.waitForTimeout(1800);
const lb=sp.getByRole('button',{name:/تسجيل الدخول/}).first();
if(await lb.count()){await lb.click(); await sp.waitForTimeout(1200);}
await sp.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
await sp.locator('input[type="password"]').first().fill('P4-test-pass-1');
await sp.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
await sp.waitForTimeout(3500);
for(const p of ['/admin-dashboard','/admin-dashboard/commerce','/admin-dashboard/ai','/admin-dashboard/reports']){
  await sp.goto(BASE+p,{waitUntil:'domcontentloaded'}).catch(()=>{});
  await sp.waitForTimeout(5000);
  d=await dump(sp);
  const blocked=/مخصصة لمدير|غير مصرح|لا تملك|Forbidden/.test(d.bodyStart);
  const leaked=/المنتجات والخصومات|إدارة المساعد الذكي|التقارير والتحليلات|طلبات الدفع/.test(d.bodyStart);
  rec('طالب P4 مباشرة '+p,'حجب بلا تسريب محتوى إداري','محجوب؟ '+blocked+' تسريب؟ '+leaked+' | '+d.bodyStart.replace(/\n/g,' ').slice(0,350),blocked&&!leaked?'PASS':'FAIL');
  await shot(sp,'phase2-f-sec-'+p.split('/').pop());
}
await ctx.close();
save('phase2-f-07b-security.json',out);
await browser.close();
