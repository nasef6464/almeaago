import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const log={};
{
 const {ctx,page}=await newPage(browser,'student-admin-attempt');
 await login(page,'<redacted-email>');
 await page.waitForTimeout(1200);
 await page.goto(BASE+'/admin-dashboard',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3200);
 const body=await page.locator('body').innerText();
 log.studentAdmin={url:page.url(),body:body.slice(0,1800),headings:(await dump(page)).headings};
 console.log('studentAdmin',JSON.stringify(log.studentAdmin));
 await shot(page,'negative-student-admin');
 // direct API checks from page context (cookies present), no CSRF header
 log.apiChecks=await page.evaluate(async()=>{
   const out={};
   const post=async(name,url,body,headers={})=>{
     try{ const r=await fetch(url,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
       out[name]={status:r.status,body:(await r.text()).slice(0,300)};
     }catch(e){ out[name]={error:String(e)}; }
   };
   await post('enrollInvalidIdNoCsrf','/api/v1/courses/not-a-valid-id/enroll',{});
   await post('enrollInvalidIdWithBadCsrf','/api/v1/courses/not-a-valid-id/enroll',{},{'X-CSRF-Token':'invalid-token-value'});
   await post('aiChatNoCsrf','/api/v1/ai/chat',{message:'مرحبا SAMAR-TEST'});
   await post('questionAssistantNoCsrf','/api/v1/ai/question-assistant',{questionId:'01a26b8f-123c-76e9-841c-74070e6f31b7',mode:'hint'});
   return out;
 });
 console.log('apiChecks',JSON.stringify(log.apiChecks,null,1));
 await ctx.close();
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('77-negatives.json',log);
await browser.close();
