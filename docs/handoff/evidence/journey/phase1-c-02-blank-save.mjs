import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-admin-blank-save');
const log={steps:{},calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-2200);
try{
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(1500);
 // blank advance through all steps
 for(const n of [2,3,4]){
   const b=page.getByRole('button',{name:new RegExp('الانتقال للخطوة '+n)}).first();
   log.steps['to'+n]={exists:await b.count()>0,enabled:await b.isEnabled().catch(()=>null)};
   if(await b.count()) await b.click().catch(e=>log.steps['to'+n].err=String(e).slice(0,200));
   await page.waitForTimeout(2000);
   log.steps['after'+n]={buttons:(await dump(page)).buttons,tail:await tail()};
   await shot(page,'phase1-c-02-blank-step'+n);
 }
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(1500); }
 log.steps.publishTab={buttons:(await dump(page)).buttons,tail:await tail()};
 const saveBtn=page.getByRole('button',{name:'حفظ الاختبار',exact:true}).first();
 log.steps.saveEnabled=await saveBtn.isEnabled().catch(()=>null);
 if(await saveBtn.count()){ await saveBtn.click().catch(()=>{}); await page.waitForTimeout(3500); }
 log.steps.afterBlankSave={url:page.url(),tail:await tail(),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-02-blank-after-save');
}catch(e){ log.error=String(e).slice(0,800); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-02-blank-save.json',log);
console.log(JSON.stringify({steps:Object.fromEntries(Object.entries(log.steps).map(([k,v])=>[k,typeof v==='object'?{...v,tail:v.tail?.slice(-600)}:v])),calls:log.calls,error:log.error},null,1));
await browser.close();
