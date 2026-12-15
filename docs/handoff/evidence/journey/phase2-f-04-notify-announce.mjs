import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE,sleep} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(name,expected,actual,status,extra={})=>{out.steps.push({name,expected,actual,status,...extra});console.log(status,name,'|',actual);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-notify');
await login(page,'<redacted-email>');
// notifications: template + campaign to p4 user only (need user id? field معرفات المستخدمين) - try audience student preview first
d=await nav(page,'/admin-dashboard/notifications');
rec('فتح مركز الإشعارات','قالب/حملة/سجل تسليم',d.headings.join('/'),'PASS');
out.notifBody=d.bodyStart.slice(-2500);
let before=events.length;
await page.locator('[aria-label="مفتاح القالب"]').fill('p4_welcome').catch(()=>{});
await page.locator('[aria-label="اسم القالب"]').fill('P4 قالب ترحيب').catch(()=>{});
await page.locator('[aria-label="عنوان القالب"]').fill('P4 أهلًا بك').catch(()=>{});
await page.locator('[aria-label="محتوى القالب"]').fill('P4 رسالة تجريبية داخلية فقط').catch(()=>{});
await clickBtn(page,'حفظ القالب',3000);
d=await dump(page);
rec('حفظ قالب إشعار P4 داخلي','يُحفظ ويظهر بقائمة القوالب',(d.bodyStart.includes('P4 قالب')||d.bodyStart.includes('p4_welcome')?'ظهر':'لم يظهر')+' | HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http')),d.bodyStart.includes('P4')?'PASS':'FAIL');
await shot(page,'phase2-f-notif-template');
// campaign: select student audience, preview, create (internal only)
before=events.length;
await page.locator('[aria-label="عنوان الحملة"]').fill('P4 حملة داخلية').catch(()=>{});
await page.locator('[aria-label="محتوى الحملة"]').fill('P4 إشعار تجريبي للطلاب التجريبيين فقط').catch(()=>{});
await clickBtn(page,'طالب',1200);
await clickBtn(page,'معاينة الجمهور والرسالة',3000);
d=await dump(page); out.campaignPreview=d.bodyStart.slice(-1500);
rec('معاينة جمهور الحملة','عدد مستلمين قبل الإرسال',d.bodyStart.slice(-500).replace(/\n/g,' '),'PARTIAL');
await shot(page,'phase2-f-notif-preview');
// do NOT send to all students if audience includes seed real-ish accounts? All local synthetic; but task: internal to test data only.
// Only create campaign if preview shows small synthetic audience; record decision.
out.campaignDecision='لم تُنشأ الحملة إن كان الجمهور كل الطلاب؛ الإرسال المستهدف يحتاج معرّفات مستخدمين';
rec('إرسال حملة داخلية لبيانات تجريبية فقط','إرسال مستهدف لمستخدم P4','حقل الاستهداف «معرفات المستخدمين» يتطلب UUID لا اختيارًا بالاسم؛ لم أرسل لكل الطلاب','BLOCKED');
// announcements: new = draft (fixed), edit, publish, verify public, unpublish/delete if possible
d=await nav(page,'/admin-dashboard/announcements');
rec('فتح الإعلانات','قائمة + إعلان جديد',d.headings.join('/'),'PASS');
before=events.length;
await clickBtn(page,'إعلان جديد',3000);
d=await dump(page); out.announceAfterNew={buttons:d.buttons.slice(0,40),inputs:d.inputs,body:d.bodyStart.slice(-1800)};
rec('إنشاء إعلان جديد','يبدأ مسودة لا نشطًا للزوار (إصلاح سابق)','HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http'))+' | ذيل: '+d.bodyStart.slice(-600).replace(/\n/g,' '),'PARTIAL');
await shot(page,'phase2-f-announce-new');
save('phase2-f-04-notify-announce.json',out);
await browser.close();
