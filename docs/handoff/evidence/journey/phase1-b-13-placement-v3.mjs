import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc2-placement-v3');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')) log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); });
try{
 await login(page,'<redacted-email>');
 for(let i=0;i<5;i++){
   await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'});
   await page.waitForTimeout(7000);
   const vc=await page.locator('button').filter({hasText:/أماكن الظهور/}).count();
   log.steps['vc_'+i]=vc;
   if(vc<=i){ await page.waitForTimeout(4000); }
   const vc2=await page.locator('button').filter({hasText:/أماكن الظهور/}).count();
   if(vc2<=i) continue;
   await page.locator('button').filter({hasText:/أماكن الظهور/}).nth(i).click(); await page.waitForTimeout(4000);
   const b=await page.locator('body').innerText();
   log.steps['title_'+i]=b.slice(b.indexOf('أماكن ظهور الاختبار'),b.indexOf('أماكن ظهور الاختبار')+160);
   if(b.includes('اختبار LC2')){
     log.steps.placementBefore=b.slice(-900);
     const selects=page.locator('select');
     if(await selects.count()>=1) await selects.nth(0).selectOption({label:'الاختبارات'}).catch(()=>{});
     if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
     const cb=page.locator('input[type=checkbox]').first(); if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
     await page.locator('button').filter({hasText:/إضافة مكان الظهور/}).first().click(); await page.waitForTimeout(4000);
     log.steps.placementAfter=(await page.locator('body').innerText()).slice(-1100);
     await shot(page,'phase1-b-45-placement-v3');
     break;
   }
 }
}catch(e){ log.error=String(e).slice(0,600); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-13-placement-v3.json',log);
console.log(JSON.stringify(log,null,1).slice(0,6000));
await browser.close();
