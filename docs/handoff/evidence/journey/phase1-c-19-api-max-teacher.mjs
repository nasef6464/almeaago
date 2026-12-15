import {launch,newPage,login,shot,save,events,BASE} from './lib.mjs';
// API-direct negatives ONLY: capture own session CSRF from login response (not stored/logged)
const browser=await launch(); const log={};
async function asRole(role,fn){
 const {ctx,page}=await newPage(browser,'c-api2-'+role);
 let csrf='';
 page.on('response',async r=>{ if(r.url().includes('/auth/login')){ try{ const j=await r.json(); csrf=j.csrfToken||''; }catch(e){} } });
 try{ await login(page,role+'@almeaa.com'); await page.waitForTimeout(2000); log[role]=await fn(page,csrf); }
 catch(e){ log[role+'Error']=String(e).slice(0,500); }
 await ctx.close().catch(()=>{});
}
await asRole('student',async (page,csrf)=>page.evaluate(async({csrf,reqs})=>{
 const out={csrfCaptured:!!csrf};
 for(const [name,url] of reqs){
   const r=await fetch(url,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({})});
   out[name]={status:r.status,body:(await r.text()).slice(0,350)};
 } return out;
},{csrf,reqs:[
 ['startLC3AgainMax1','/api/v1/assessment-placements/01a26c1f-777c-7c5a-a934-e89e14880942/start'],
 ['startSAMARAgainMax3','/api/v1/assessment-placements/01a26b9a-4872-7670-a94a-9bf2dea07323/start'],
 ['doubleSubmitLC3','/api/v1/assessment-attempts/01a26c21-c4f2-78a2-a36b-8406346a8a03/submit'],
]}));
await asRole('teacher',async (page,csrf)=>{
 const api=await page.evaluate(async(reqs)=>{
   const out={};
   for(const [name,url] of reqs){ const r=await fetch(url,{credentials:'include'}); out[name]={status:r.status,body:(await r.text()).slice(0,300)}; }
   return out;
 },[
  ['otherResult','/api/v1/assessment-attempts/01a26c21-c4f2-78a2-a36b-8406346a8a03/result'],
  ['classesOwnSchool','/api/v1/schools/018f0000-0000-7000-9000-000000000001/classes?page=1&limit=100'],
  ['rosterOwnSchool','/api/v1/schools/018f0000-0000-7000-9000-000000000001/roster?page=1&limit=20&role=student'],
 ]);
 await page.goto(BASE+'/school-teacher-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(10000);
 const b=await page.locator('body').innerText();
 await shot(page,'phase1-c-19-teacher-dashboard');
 return {api,uiBody:b.slice(-2200),url:page.url()};
});
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-19-api-max-teacher.json',log);
console.log(JSON.stringify({student:log.student,teacherApi:log.teacher?.api,teacherUi:log.teacher?.uiBody?.slice(-1200),errors:[log.studentError,log.teacherError]},null,1));
await browser.close();
