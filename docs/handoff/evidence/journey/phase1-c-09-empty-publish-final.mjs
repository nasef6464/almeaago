import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={calls:[]};
// admin publish empty
{
 const {ctx,page}=await newPage(browser,'c-empty-pub');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
 await login(page,'<redacted-email>');
 await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(3000);
 await page.locator('input[placeholder*="بحث"]').first().fill('LC3-EMPTY-1'); await page.waitForTimeout(1800);
 await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(3000);
 const pub=page.locator('button').filter({hasText:/^نشر الاختبار$/}).first();
 log.publishExists=await pub.count()>0;
 if(await pub.count()){ await pub.click(); await page.waitForTimeout(4000); log.afterPublish=(await page.locator('body').innerText()).slice(-1200); log.buttonsAfter=(await dump(page)).buttons; await shot(page,'phase1-c-09-after-publish-empty'); }
 // enable tab if still in editor
 const tab=page.locator('button').filter({hasText:'الصلاحيات والنشر'}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(2000);
   const en=page.locator('button').filter({hasText:/^إتاحة الاختبار$/}).first();
   log.enable={exists:await en.count()>0,enabled:await en.isEnabled().catch(()=>null)};
   if(await en.count()&&log.enable.enabled){ await en.click(); await page.waitForTimeout(4000); log.afterEnable=(await page.locator('body').innerText()).slice(-1200); await shot(page,'phase1-c-09-after-enable-empty'); }
 }
 await ctx.close();
}
// student tries to see/start empty
{
 const {ctx,page}=await newPage(browser,'c-student-empty');
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,400);}catch(e){} log.calls.push({student:true,m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
 await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
 log.studentLanding={url:page.url(),tail:(await page.locator('body').innerText()).slice(-1500)};
 // assessments page direct
 await page.goto(BASE+'/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
 let body=await page.locator('body').innerText();
 log.studentAssessments={url:page.url(),hasLC3:body.includes('LC3'),tail:body.slice(-2000),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-09-student-assessments');
 await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-09-empty-publish-final.json',log);
console.log(JSON.stringify({publish:log.publishExists,afterPublish:log.afterPublish?.slice(-500),enable:log.enable,afterEnable:log.afterEnable?.slice(-500),studentHasLC3:log.studentAssessments?.hasLC3,studentTail:log.studentAssessments?.tail?.slice(-800),calls:log.calls},null,1));
await browser.close();
