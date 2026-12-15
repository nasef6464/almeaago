import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-empty-publish2');
const log={actions:[],calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1800);
try{
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 log.listTail=await tail();
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
 log.open={buttons:(await dump(page)).buttons,tail:await tail()};
 await shot(page,'phase1-c-05-approved-empty-open');
 for(const label of ['نشر','نشر الاختبار','اعتماد ونشر','حفظ ونشر الاختبار الآن','إرسال للمراجعة','اعتماد']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
   const exists=await btn.count()>0;
   const rec={label,exists,enabled:exists?await btn.isEnabled().catch(()=>null):null};
   log.actions.push(rec);
   if(exists && /نشر/.test(label)){ await btn.click().catch(e=>rec.err=String(e).slice(0,200)); await page.waitForTimeout(3000); rec.afterTail=await tail(); rec.buttonsAfter=(await dump(page)).buttons; await shot(page,'phase1-c-05-after-publish'); break; }
 }
 log.final={buttons:(await dump(page)).buttons,tail:await tail(),url:page.url()};
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-05-empty-publish2.json',log);
console.log(JSON.stringify({openButtons:log.open?.buttons,actions:log.actions.map(a=>({label:a.label,exists:a.exists,enabled:a.enabled,after:a.afterTail?.slice(-600)})),calls:log.calls,finalTail:log.final?.tail?.slice(-600),error:log.error},null,1));
await browser.close();
