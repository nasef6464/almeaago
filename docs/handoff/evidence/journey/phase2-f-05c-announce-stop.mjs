import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,shot,events,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const browser=await launch(); let d;
// guest: capture announcement API responses
const {ctx:gctx,page:gp}=await newPage(browser,'f-guest3');
const resps=[];
gp.on('response',async r=>{ if(/announce/i.test(r.url())) resps.push({url:r.url(),status:r.status(),body:(await r.text().catch(()=>'')).slice(0,400)}); });
await gp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await gp.waitForTimeout(8000);
out.guestAnnounceApi=resps;
rec('طلب إعلانات الزائر من الشبكة','جلب الإعلان النشط',JSON.stringify(resps).slice(0,600),resps.length?'PARTIAL':'FAIL');
await gctx.close();
// admin stop
const {page}=await newPage(browser,'f-clean2');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/announcements');
out.listBody=d.bodyStart.slice(-1200);
const item=page.getByText('P4 إعلان تجريبي').first();
console.log('item count',await item.count());
if(await item.count()){await item.scrollIntoViewIfNeeded().catch(()=>{}); await item.click(); await page.waitForTimeout(2500);
  d=await dump(page); console.log('buttons',d.buttons.filter(b=>/نشط|متوقف|حفظ|حذف/.test(b)).join('|'));
  const on=page.getByRole('button',{name:'نشط',exact:true}).first();
  if(await on.count()){await on.scrollIntoViewIfNeeded().catch(()=>{}); await on.click(); await page.waitForTimeout(2000);}
  await clickBtn(page,'حفظ التعديلات',3000);
  d=await dump(page);
  rec('إيقاف إعلان P4','متوقف بعد الحفظ','أزرار: '+d.buttons.filter(b=>/متوقف|نشط/.test(b)).join('|'),'PARTIAL');
  await shot(page,'phase2-f-announce-stopped');
}
save('phase2-f-05c-announce-stop.json',out);
await browser.close();
