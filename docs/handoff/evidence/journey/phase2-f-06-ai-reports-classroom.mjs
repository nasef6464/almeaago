import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-ai');
await login(page,'<redacted-email>');
d=await nav(page,'/admin-dashboard/ai');
out.aiBody=d.bodyStart.slice(0,3000);
rec('فتح إدارة AI','جاهزية/حصص/استهلاك/سجل تفاعلات',d.headings.join(' / '),'PASS');
const quotaLines=d.bodyStart.split('\n').filter(l=>/حصة|استهلاك|كوتة|tokens|ميزانية|مزود/.test(l)).slice(0,15);
rec('عرض حصص واستهلاك AI','أرقام حصة/مستهلك واضحة',quotaLines.join(' | ').slice(0,700),'PARTIAL');
await shot(page,'phase2-f-ai-admin');
// diagnostic assistant (local fallback, no paid provider)
const q=page.locator('[aria-label="سؤال مساعد المدير"]');
if(await q.count()){
  await q.fill('P4 ما حالة المنصة؟');
  let before=events.length;
  await clickBtn(page,'شخّص',6000);
  d=await dump(page);
  rec('مساعد المدير التشخيصي ببديل محلي','رد دون مزود مدفوع','HTTP '+JSON.stringify(evSince(before).filter(e=>e.type==='http'))+' | '+d.bodyStart.slice(-500).replace(/\n/g,' '),'PARTIAL');
  await shot(page,'phase2-f-ai-diagnostic');
}
// provider test buttons exist - do NOT test paid providers; record
rec('اختبار مزودي AI','بديل محلي فقط','أزرار اختبار مزود موجودة لعدة مزودين؛ لم أضغطها (لا مزود مدفوع/مفاتيح)','BLOCKED');
// reports: accuracy vs known, CSV export, print preview
d=await nav(page,'/admin-dashboard/reports');
out.reportsBody=d.bodyStart.slice(0,3000);
rec('فتح التقارير والتحليلات','فترة/أضعف مهارات/أحدث نتائج',d.headings.join(' / '),'PASS');
await shot(page,'phase2-f-reports');
// CSV download
try{
  const [dl]=await Promise.all([page.waitForEvent('download',{timeout:12000}),clickBtn(page,'CSV',500)]);
  const path='/home/hatch/workspace/tools/almeaa-stack/journey/phase2-f-reports.csv';
  await dl.saveAs(path);
  const fs=await import('node:fs');
  const content=fs.readFileSync(path,'utf8');
  rec('تصدير تقرير CSV','ملف ينزل بمحتوى','حجم '+content.length+' | أول سطر: '+content.split('\n')[0].slice(0,200),content.length>10?'PASS':'FAIL');
}catch(e){ rec('تصدير تقرير CSV','ملف ينزل','لا تنزيل خلال المهلة: '+String(e).slice(0,120),'FAIL'); }
// print preview
let before=events.length;
await clickBtn(page,'معاينة الطباعة / PDF',3000);
d=await dump(page);
rec('معاينة طباعة/PDF التقرير','معاينة قابلة للطباعة','URL '+d.url.replace(BASE,'')+' | '+d.headings.join('/')+' | '+d.bodyStart.slice(-300).replace(/\n/g,' '),'PARTIAL');
await shot(page,'phase2-f-reports-print');
// classroom admin
d=await nav(page,'/admin-dashboard/classroom');
out.classroomBody=d.bodyStart.slice(0,2000);
rec('فصل ذكي عند مدير المنصة','تفعيل وحدة للمدارس',d.headings.join(' / ')+' | '+d.buttons.slice(3,10).join('|'),'PARTIAL');
await shot(page,'phase2-f-classroom-admin');
// teacher classroom (known no assignment)
const {ctx:tctx,page:tp}=await newPage(browser,'f-teacher');
await login(tp,'<redacted-email>');
d=await dump(tp);
const clsLink=d.links.find(l=>/حصة|فصل/.test(l.t||''));
out.teacherLinks=d.links.slice(0,30);
rec('هبوط المعلم وروابط الحصص','رابط إدارة حصص',d.url.replace(BASE,'')+' | '+(clsLink?clsLink.t+':'+clsLink.href:'لا رابط حصة'),'PARTIAL');
if(clsLink){ await tp.goto(BASE+clsLink.href,{waitUntil:'domcontentloaded'}).catch(()=>{}); await tp.waitForTimeout(3000); d=await dump(tp);
  rec('إنشاء/إطلاق حصة ذكية كمعلم','نموذج حصة بـPIN وانضمام',d.headings.join('/')+' | '+d.bodyStart.slice(-600).replace(/\n/g,' '),'BLOCKED');
  await shot(tp,'phase2-f-teacher-classroom');
}
await tctx.close();
save('phase2-f-06-ai-reports-classroom.json',out);
await browser.close();
