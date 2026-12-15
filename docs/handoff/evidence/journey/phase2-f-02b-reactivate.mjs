import {launch,newPage,login,save} from './lib.mjs';
import {nav,clickBtn,evSince,shot,events,dump,BASE} from './phase2-f-lib.mjs';
const out={steps:[]};
const rec=(n,e,a,s)=>{out.steps.push({name:n,expected:e,actual:a,status:s});console.log(s,n,'|',a);};
const browser=await launch(); let d;
const {page}=await newPage(browser,'f-react');
await login(page,'<redacted-email>');
await nav(page,'/admin-dashboard/users');
await page.locator('input[placeholder^="ابحث بالاسم"]').first().fill('<redacted-email>');
await page.waitForTimeout(2500);
d=await dump(page); out.before={buttons:d.buttons,body:d.bodyStart.slice(-800)};
// click row name for edit?
const row=page.getByText('<redacted-email>').first();
await row.click().catch(()=>{}); await page.waitForTimeout(2000);
d=await dump(page); out.afterRowClick={url:d.url,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart.slice(-1000)};
rec('نقر صف المستخدم للتعديل','نموذج تعديل أو تفاصيل','URL '+d.url.replace(BASE,'')+' | مدخلات: '+d.inputs.map(i=>i.ph||i.label).join(',')+' | أزرار: '+d.buttons.slice(-8).join('|'),'PARTIAL');
await shot(page,'phase2-f-user-row');
// reactivate: click متوقف, dump any dialog, click confirm-like
await nav(page,'/admin-dashboard/users');
await page.locator('input[placeholder^="ابحث بالاسم"]').first().fill('<redacted-email>');
await page.waitForTimeout(2500);
const btn=page.getByRole('button',{name:'متوقف',exact:true}).first();
console.log('متوقف count',await btn.count());
await btn.click(); await page.waitForTimeout(2000);
d=await dump(page); out.afterToggleClick={buttons:d.buttons,body:d.bodyStart.slice(-1000)};
console.log('after toggle buttons:',d.buttons.join('|'));
await shot(page,'phase2-f-reactivate-dialog');
const cands=['تأكيد','تفعيل الحساب','تفعيل','نعم','استعادة','موافق'];
for(const c of cands){ const b=page.getByRole('button',{name:c,exact:false}).last(); if(await b.count() && await b.isVisible().catch(()=>false)){ console.log('clicking',c); await b.click().catch(()=>{}); await page.waitForTimeout(2500); break; } }
d=await dump(page);
rec('استعادة حساب P4 المعطّل','يعود نشطًا','أزرار الحالة: '+d.buttons.filter(x=>/نشط|متوقف/.test(x)).join(',')+' | '+d.bodyStart.slice(-300).replace(/\n/g,' '),d.buttons.includes('نشط')?'PASS':'FAIL');
await shot(page,'phase2-f-reactivated');
save('phase2-f-02b-reactivate.json',out);
await browser.close();
