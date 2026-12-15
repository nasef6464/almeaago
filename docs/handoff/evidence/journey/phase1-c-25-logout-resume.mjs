import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={calls:[],steps:{}};
let attemptUrl='';
{
 const {ctx,page}=await newPage(browser,'c-resume1');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
 try{
  await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
  await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515&tab=exams',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(12000);
  let b=await page.locator('body').innerText();
  if(!b.includes('LC3 استئناف')){ await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(12000); b=await page.locator('body').innerText(); }
  log.steps.listHasResume=b.includes('LC3 استئناف');
  const clicked=await page.evaluate(()=>{
    const btns=[...document.querySelectorAll('button')].filter(x=>/ابدأ الاختبار/.test(x.innerText));
    for(const btn of btns){ let el=btn; for(let i=0;i<8&&el;i++){ if(el.innerText&&el.innerText.includes('LC3 استئناف')){ btn.click(); return 'clicked'; } el=el.parentElement; } }
    return 'not-found';
  });
  log.steps.startClick=clicked; await page.waitForTimeout(7000);
  attemptUrl=page.url();
  log.steps.attempt={url:attemptUrl,body:(await page.locator('body').innerText()).slice(0,1500)};
  const opt=page.locator('button').filter({hasText:/^ب5$/}).first();
  if(await opt.count()){ await opt.click(); await page.waitForTimeout(3500); }
  log.steps.afterAnswer=(await page.locator('body').innerText()).slice(0,1200);
  await shot(page,'phase1-c-25-before-logout');
  // UI logout attempt: account button then تسجيل الخروج
  const acct=page.locator('button').filter({hasText:/حسابي/}).first();
  if(await acct.count()){ await acct.click().catch(()=>{}); await page.waitForTimeout(2500); }
  log.steps.accountMenu={body:(await page.locator('body').innerText()).slice(-1200),buttons:(await dump(page)).buttons};
  const out=page.locator('button,a').filter({hasText:/تسجيل الخروج|خروج/}).first();
  log.steps.logoutExists=await out.count()>0;
  if(await out.count()){ await out.click().catch(()=>{}); await page.waitForTimeout(4000); log.steps.afterLogout={url:page.url(),body:(await page.locator('body').innerText()).slice(-1000)}; }
 }catch(e){ log.steps.error1=String(e).slice(0,700); }
 await ctx.close().catch(()=>{});
}
log.attemptUrl=attemptUrl;
{
 const {ctx,page}=await newPage(browser,'c-resume2');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({phase2:true,m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
 try{
  await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
  if(attemptUrl){ await page.goto(attemptUrl,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(10000);
    log.steps.afterReloginAttempt={url:page.url(),body:(await page.locator('body').innerText()).slice(0,1800),buttons:(await dump(page)).buttons};
    await shot(page,'phase1-c-25-after-relogin');
  }
  // double-click submit
  const sub=page.locator('button').filter({hasText:/تسليم الاختبار/}).first();
  log.steps.submitExists=await sub.count()>0;
  if(await sub.count()){ await sub.click(); await page.waitForTimeout(3000);
    log.steps.submitDialog={body:(await page.locator('body').innerText()).slice(-1300),buttons:(await dump(page)).buttons};
    const conf=page.locator('button').filter({hasText:/تأكيد التسليم|تسليم نهائي/}).first();
    if(await conf.count()){ await conf.click(); await page.waitForTimeout(200); await conf.click().catch(()=>{}); await page.waitForTimeout(6000); }
    log.steps.afterSubmit={url:page.url(),body:(await page.locator('body').innerText()).slice(0,1800)};
    await shot(page,'phase1-c-25-after-double-submit');
  }
 }catch(e){ log.steps.error2=String(e).slice(0,700); }
 await ctx.close().catch(()=>{});
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-25-logout-resume.json',log);
console.log(JSON.stringify({list:log.steps.listHasResume,start:log.steps.startClick,attemptUrl,afterAnswer:log.steps.afterAnswer?.slice(0,500),logout:log.steps.logoutExists,afterLogout:log.steps.afterLogout,afterRelogin:log.steps.afterReloginAttempt?.body?.slice(0,800),submit:log.steps.submitExists,dialog:log.steps.submitDialog?.body?.slice(-600),afterSubmit:log.steps.afterSubmit,calls:log.calls,errors:[log.steps.error1,log.steps.error2]},null,1));
await browser.close();
