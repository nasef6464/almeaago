import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-incomplete');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
const tail=async()=>(await page.locator('body').innerText()).slice(-1600);
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
 // blank question
 await page.locator('a[href="/admin-dashboard/questions"]').first().click(); await page.waitForTimeout(8000);
 const nq=page.getByRole('button',{name:'سؤال جديد',exact:true}).first();
 log.steps.newQuestionExists=await nq.count()>0;
 if(await nq.count()){ await nq.click(); await page.waitForTimeout(4000);
   log.steps.questionForm={inputs:(await dump(page)).inputs.slice(0,20),buttons:(await dump(page)).buttons,tail:await tail()};
   await shot(page,'phase1-c-21-blank-question');
   const sv=page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).first();
   log.steps.saveQ={exists:await sv.count()>0,enabled:await sv.isEnabled().catch(()=>null)};
   if(await sv.count()){ await sv.click().catch(()=>{}); await page.waitForTimeout(4500); log.steps.afterBlankQ={tail:await tail(),buttons:(await dump(page)).buttons}; await shot(page,'phase1-c-21-blank-question-after'); }
   const close=page.getByRole('button',{name:/إغلاق/}).first();
   if(await close.count()){ await close.click().catch(()=>{}); await page.waitForTimeout(2000); }
 }
 // blank package
 await page.locator('a[href="/admin-dashboard/commerce"]').first().click(); await page.waitForTimeout(8000);
 log.steps.commerce={tail:await tail(),buttons:(await dump(page)).buttons,inputs:(await dump(page)).inputs.slice(0,25)};
 await shot(page,'phase1-c-21-commerce');
 const cp=page.getByRole('button',{name:'إنشاء الباقة',exact:true}).first();
 log.steps.createPkg={exists:await cp.count()>0,enabled:await cp.isEnabled().catch(()=>null)};
 if(await cp.count()&&log.steps.createPkg.enabled){ await cp.click().catch(()=>{}); await page.waitForTimeout(4500); log.steps.afterBlankPkg={tail:await tail()}; await shot(page,'phase1-c-21-blank-package-after'); }
}catch(e){ log.error=String(e).slice(0,800); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-21-incomplete-forms.json',log);
console.log(JSON.stringify({newQ:log.steps.newQuestionExists,saveQ:log.steps.saveQ,afterBlankQ:log.steps.afterBlankQ?.tail?.slice(-800),commerceTail:log.steps.commerce?.tail?.slice(-800),createPkg:log.steps.createPkg,afterBlankPkg:log.steps.afterBlankPkg?.tail?.slice(-800),calls:log.calls,error:log.error},null,1));
await browser.close();
