import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE} from './phase2-f-lib.mjs';
import {execSync} from 'node:child_process';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const p4id=JSON.parse(execSync(`node dbq.mjs "select id from users where email='<redacted-email>'"`,{cwd:'/home/hatch/workspace/tools/almeaa-stack/journey'}).toString().trim()).id;
out.note='UUID قُرئ من DB قراءةً فقط لاستخدامه في حقل واجهة يتطلب UUID؛ غياب منتقي بالاسم عيب موثق، والإرسال نفسه من الواجهة';
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-ann');
await login(page,'<redacted-email>');
// targeted campaign to P4 only
d=await nav(page,'/admin-dashboard/notifications');
await page.locator('[aria-label="عنوان الحملة"]').fill('P4 حملة مستهدفة').catch(()=>{});
await page.locator('[aria-label="محتوى الحملة"]').fill('P4 إشعار داخلي تجريبي لك فقط').catch(()=>{});
await page.locator('[aria-label="معرفات المستخدمين"]').fill(p4id).catch(e=>console.log('ids fill fail'));
await clickBtn(page,'معاينة الجمهور والرسالة',3000);
d=await dump(page);
const m=d.bodyStart.match(/معاينة الجمهور والرسالة: ([^\n]*)/);
rec('معاينة حملة مستهدفة P4','مستلم واحد',m?m[1]:d.bodyStart.slice(-400).replace(/\n/g,' '),m&&/1 مستلم|مستلم واحد/.test(m[1])?'PASS':'PARTIAL');
await shot(page,'phase2-f-notif-target-preview');
const confirm=page.getByText(/أؤكد مراجعة المعاينة/).first();
if(await confirm.count()){await confirm.click().catch(()=>{}); await page.waitForTimeout(1000);}
let before=events.length;
await clickBtn(page,'إنشاء الحملة',4000);
d=await dump(page);
rec('إنشاء/إرسال حملة داخلية لمستخدم P4','تسليم in_app في السجل','HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http'))+' | '+d.bodyStart.slice(-600).replace(/\n/g,' '),'PARTIAL');
await shot(page,'phase2-f-notif-sent');
// announcement P4: create, title, save draft, publish, guest check, stop
d=await nav(page,'/admin-dashboard/announcements');
if(!d.bodyStart.includes('P4 إعلان')){
  await clickBtn(page,'إعلان جديد',2500);
  d=await dump(page);
  const title=page.locator('input[value="إعلان جديد"]').first();
  await title.scrollIntoViewIfNeeded(); await title.fill('P4 إعلان تجريبي');
  await page.locator('textarea').first().fill('P4 نص إعلان للفحص فقط');
  rec('إعلان P4 جديد يبدأ متوقفًا/مسودة','زر حالة متوقف قبل النشر','أزرار: '+d.buttons.filter(b=>/متوقف|نشط|حفظ/.test(b)).join('|'),d.buttons.includes('متوقف')?'PASS':'FAIL');
  await clickBtn(page,'حفظ التعديلات',3000);
  d=await dump(page);
  rec('حفظ إعلان P4 مسودة','يظهر بالقائمة متوقفًا',(d.bodyStart.includes('P4 إعلان')?'ظهر':'لم يظهر'),'PARTIAL');
  await shot(page,'phase2-f-announce-draft');
  // publish: click متوقف toggle in editor
  await clickBtn(page,'متوقف',2500);
  d=await dump(page);
  rec('نشر إعلان P4','يصبح نشطًا','أزرار حالة: '+d.buttons.filter(b=>/متوقف|نشط/.test(b)).join('|'),d.buttons.includes('نشط')?'PASS':'FAIL');
  await clickBtn(page,'حفظ التعديلات',2500);
}
// guest sees it?
const {ctx:gctx,page:gp}=await newPage(browser,'f-guest-ann');
await gp.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await gp.waitForTimeout(4000);
d=await dump(gp);
rec('ظهور إعلان P4 المنشور للزائر','نافذة/شريط بالإعلان','ظاهر؟ '+d.bodyStart.includes('P4 إعلان'),'PARTIAL');
await shot(gp,'phase2-f-announce-guest');
await gctx.close();
// stop it again (cleanup so parallel tracks not polluted)
d=await nav(page,'/admin-dashboard/announcements');
const annBtn=page.getByRole('button',{name:/P4 إعلان/}).first();
if(await annBtn.count()){await annBtn.click(); await page.waitForTimeout(2000);
  await clickBtn(page,'نشط',2000);
  await clickBtn(page,'حفظ التعديلات',2500);
  d=await dump(page);
  rec('إيقاف إعلان P4 بعد الفحص','يعود متوقفًا','أزرار: '+d.buttons.filter(b=>/متوقف|نشط/.test(b)).join('|'),'PARTIAL');
}
save('phase2-f-05-announce-notify-target.json',out);
await browser.close();
