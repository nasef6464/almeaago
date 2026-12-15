import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-empty-publish');
const log={actions:[],calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1800);
try{
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 // LC3 is first row (newest) - verify by locating card containing LC3 then its فتح button
 const card=page.locator('div').filter({hasText:'LC3-EMPTY-1'}).last();
 log.cardText=(await card.innerText().catch(()=>'' )).slice(0,400);
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
 log.open={buttons:(await dump(page)).buttons,tail:await tail()};
 await shot(page,'phase1-c-04-empty-open');
 for(const label of ['إرسال للمراجعة','اعتماد','نشر','نشر الاختبار','اعتماد ونشر','حفظ ونشر الاختبار الآن']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
   const exists=await btn.count()>0;
   log.actions.push({label,exists,enabled:exists?await btn.isEnabled().catch(()=>null):null});
   if(exists){ await btn.click().catch(e=>log.actions.at(-1).err=String(e).slice(0,200)); await page.waitForTimeout(3000);
     log.actions.at(-1).afterTail=await tail(); log.actions.at(-1).buttonsAfter=(await dump(page)).buttons;
     await shot(page,'phase1-c-04-after-'+label.replace(/\s/g,'-'));
   }
 }
 log.final={buttons:(await dump(page)).buttons,tail:await tail()};
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-04-empty-publish.json',log);
console.log(JSON.stringify({card:log.cardText,openButtons:log.open?.buttons,actions:log.actions.map(a=>({label:a.label,exists:a.exists,enabled:a.enabled,after:a.afterTail?.slice(-500)})),calls:log.calls,error:log.error},null,1));
await browser.close();
