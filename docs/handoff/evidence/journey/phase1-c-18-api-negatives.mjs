import {launch,newPage,login,shot,save,events,BASE} from './lib.mjs';
// API-direct negatives ONLY (documented as such): max-attempts bypass, other-result, school isolation
const browser=await launch(); const log={};
async function asRole(role,fn){
 const {ctx,page}=await newPage(browser,'c-api-'+role);
 try{ await login(page,role+'@almeaa.com'); await page.waitForTimeout(2000); log[role]=await fn(page); }
 catch(e){ log[role+'Error']=String(e).slice(0,500); }
 await ctx.close().catch(()=>{});
}
const helper=`async (reqs)=>{
  const csrf=(document.cookie.split(';').map(s=>s.trim()).find(s=>/csrf/i.test(s))||'').split('=').slice(1).join('=');
  const ls={}; for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i); if(/csrf/i.test(k)) ls[k]='present';}
  const out={cookieCsrfPresent:!!csrf,lsCsrf:Object.keys(ls)};
  for(const [name,method,url,body] of reqs){
    try{ const r=await fetch(url,{method,credentials:'include',headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':decodeURIComponent(csrf)}:{})},body:body?JSON.stringify(body):undefined});
      out[name]={status:r.status,body:(await r.text()).slice(0,350)}; }catch(e){ out[name]={error:String(e)}; }
  } return out; }`;
await asRole('student',async page=>page.evaluate(`(${helper})([
 ['startLC3AgainMax1','POST','/api/v1/assessment-placements/01a26c1f-777c-7c5a-a934-e89e14880942/start',{}],
 ['startSAMARAgainMax3','POST','/api/v1/assessment-placements/01a26b9a-4872-7670-a94a-9bf2dea07323/start',{}],
 ['emptyExamAttempt','POST','/api/v1/assessment-placements/018f0000-0000-7000-8000-000000000099/start',{}],
 ['resultFake','GET','/api/v1/assessment-attempts/018f0000-0000-7000-8000-000000000099/result',null],
])`));
await asRole('teacher',async page=>{
 const api=await page.evaluate(`(${helper})([
  ['otherStudentResult','GET','/api/v1/assessment-attempts/01a26c21-c4f2-78a2-a36b-8406346a8a03/result',null],
  ['otherStudentAttempt','GET','/api/v1/assessment-attempts/01a26c21-c4f2-78a2-a36b-8406346a8a03',null],
  ['schoolClasses','GET','/api/v1/schools/018f0000-0000-7000-9000-000000000001/classes?page=1&limit=100',null],
  ['schoolRoster','GET','/api/v1/schools/018f0000-0000-7000-9000-000000000001/roster?page=1&limit=20&role=student',null],
 ])`);
 // UI: teacher dashboard classes
 await page.goto(BASE+'/school-teacher-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(9000);
 const b=await page.locator('body').innerText();
 await shot(page,'phase1-c-18-teacher-dashboard');
 return {api,ui:{url:page.url(),body:b.slice(-2000)}};
});
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-18-api-negatives.json',log);
console.log(JSON.stringify(log,null,1).slice(0,4500));
await browser.close();
