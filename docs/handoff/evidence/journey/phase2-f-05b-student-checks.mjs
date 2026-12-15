import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const browser=await launch(); let d;
// guest announcement retest, longer wait
const {ctx:gctx,page:gp}=await newPage(browser,'f-guest2');
await gp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await gp.waitForTimeout(9000);
d=await dump(gp);
rec('إعلان P4 النشط عند الزائر (انتظار 9ث)','نافذة الإعلان','ظاهر؟ '+d.bodyStart.includes('P4 إعلان')+' | أزرار: '+d.buttons.slice(0,15).join('|'),d.bodyStart.includes('P4 إعلان')?'PASS':'FAIL');
await shot(gp,'phase2-f-announce-guest2');
await gctx.close();
// P4 student: bell notifications + redeem/activation surface + rewards surface
const {ctx,page:sp}=await newPage(browser,'f-p4b');
await sp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await sp.waitForTimeout(1800);
const lb=sp.getByRole('button',{name:/تسجيل الدخول/}).first();
if(await lb.count()){await lb.click(); await sp.waitForTimeout(1200);}
await sp.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
await sp.locator('input[type="password"]').first().fill('P4-test-pass-1');
await sp.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
await sp.waitForTimeout(3500);
d=await dump(sp);
rec('إعلان P4 عند طالب مسجل','يظهر أو لا حسب الجمهور (كل الزوار)','ظاهر؟ '+d.bodyStart.includes('P4 إعلان'),'PARTIAL');
const bell=sp.getByRole('button',{name:/الإشعارات/}).first();
if(await bell.count()){await bell.click(); await sp.waitForTimeout(2500); d=await dump(sp);
  rec('جرس إشعارات طالب P4','إشعار الحملة المستهدفة','ظاهر؟ '+d.bodyStart.includes('P4 حملة')+' | '+d.bodyStart.slice(-500).replace(/\n/g,' '),d.bodyStart.includes('P4 حملة')?'PASS':'FAIL');
  await shot(sp,'phase2-f-student-bell');
}
// search dashboard links for redeem/rewards/packages
d=await dump(sp); out.studentLinks=d.links;
const cand=d.links.filter(l=>/كود|تفعيل|مكاف|نقاط|باق|اشتراك|محفظ|رصيد/.test(l.t||''));
rec('روابط كود تفعيل/مكافآت/باقات عند الطالب','مدخل استرداد كود ورصيد مكافآت',cand.length?cand.map(l=>l.t+':'+l.href).join('، '):'لا روابط مطابقة في اللوحة','PARTIAL');
// profile page
await sp.goto(BASE+'/profile',{waitUntil:'domcontentloaded'}).catch(()=>{});
await sp.waitForTimeout(3000); d=await dump(sp);
out.profile={url:d.url,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart.slice(0,2500)};
rec('ملف طالب P4','بيانات/تفضيلات/كود ربط',d.headings.join('/')+' | مدخلات: '+d.inputs.map(i=>i.ph||i.label).join(',').slice(0,300),'PARTIAL');
await shot(sp,'phase2-f-student-profile');
await ctx.close();
// admin stop P4 announcement (cleanup)
const {page}=await newPage(browser,'f-clean');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/announcements');
const annBtn=page.getByRole('button',{name:/P4 إعلان تجريبي/}).first();
if(await annBtn.count()){await annBtn.scrollIntoViewIfNeeded().catch(()=>{}); await annBtn.click(); await page.waitForTimeout(2000);
  d=await dump(page); console.log('editor buttons',d.buttons.filter(b=>/نشط|متوقف|حفظ|حذف/.test(b)).join('|'));
  await clickBtn(page,'نشط',2000);
  await clickBtn(page,'حفظ التعديلات',2500);
  d=await dump(page);
  rec('إيقاف إعلان P4 بعد الفحص','متوقف','أزرار: '+d.buttons.filter(b=>/متوقف|نشط/.test(b)).join('|'),'PARTIAL');
} else rec('إيقاف إعلان P4','زر الإعلان بالقائمة','غير موجود','FAIL');
save('phase2-f-05b-student-checks.json',out);
await browser.close();
