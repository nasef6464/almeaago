import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-timed-pub');
const log={calls:[],steps:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1000);
async function openLC3(){
 const link=page.locator('a[href="/admin-dashboard/assessments"]').first();
 if(await link.count()){ await link.click().catch(()=>{}); await page.waitForTimeout(6000); }
 const s=page.locator('input[placeholder*="بحث"]').first();
 if(await s.count()){ await s.fill('LC3-RESUME-1'); await page.waitForTimeout(2500); }
 log.steps.push({list:await tail()});
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(5000);
 log.steps.push({openButtons:(await dump(page)).buttons});
}
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2000);
 await openLC3();
 for(const label of ['إرسال للمراجعة','اعتماد','نشر الاختبار']){
   let btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
   if(!(await btn.count())){ await openLC3(); btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first(); }
   log.steps.push({label,exists:await btn.count()>0});
   if(await btn.count()){ await btn.click(); await page.waitForTimeout(4500); log.steps.push({after:label,tail:await tail(),buttons:(await dump(page)).buttons}); }
 }
 // enable
 await openLC3();
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(3000); }
 log.steps.push({publishTab:await tail(),buttons:(await dump(page)).buttons});
 const en=page.locator('button').filter({hasText:/^إتاحة الاختبار$/}).first();
 log.enable={exists:await en.count()>0,enabled:await en.isEnabled().catch(()=>null)};
 if(await en.count()&&log.enable.enabled){ await en.click(); await page.waitForTimeout(5000); log.afterEnable=await tail(); await shot(page,'phase1-c-23-timed-enabled'); }
}catch(e){ log.error=String(e).slice(0,900); await shot(page,'phase1-c-23-error'); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-23-lc3-timed-publish.json',log);
console.log(JSON.stringify({steps:log.steps.map(s=>JSON.stringify(s).slice(0,500)),enable:log.enable,afterEnable:log.afterEnable?.slice(-500),calls:log.calls,error:log.error},null,1));
await browser.close();
