import {launch,newPage,dump,shot,events,login,save,brief,evSummary,BASE} from './part2-lib.mjs';
const browser=await launch(); const out={};
// parent prefs persist + API negatives using own session cookies via page.evaluate fetch (same origin)
{
 const {ctx,page}=await newPage(browser,'parent-neg');
 await login(page,'<redacted-email>');
 await page.goto(BASE+'/profile',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
 const boxes=page.locator('input[type=checkbox]');
 out.prefsAfterRelogin=[await boxes.nth(0).isChecked(),await boxes.nth(1).isChecked()];
 out.parentApi=await page.evaluate(async()=>{
   const r={};
   const j=async(m,u,body,headers)=>{try{const res=await fetch(u,{method:m,credentials:'include',headers:{'Content-Type':'application/json',...(headers||{})},body:body?JSON.stringify(body):undefined});return {status:res.status,text:(await res.text()).slice(0,300)};}catch(e){return {error:String(e)};}};
   // weekly report write without CSRF
   r.reportNoCsrf=await j('POST','/api/v1/parents/weekly-report/send',{});
   r.reportForgedCsrf=await j('POST','/api/v1/parents/weekly-report/send',{},{'X-CSRF-Token':'forged'});
   // link attempt with student code 000005 / unlinked new student id guess via code endpoints discovery: try common
   r.linkCode=await j('POST','/api/v1/parents/link',{code:'000005'});
   r.dashboard=await j('GET','/api/v1/parents/dashboard?page=1&limit=20');
   return r;
 });
 await ctx.close();
}
// teacher/director cross-scope API
for(const role of ['teacher','director','supervisor','coach']){
 const {ctx,page}=await newPage(browser,role+'-neg');
 await login(page,role+'@almeaa.com');
 out[role+'Api']=await page.evaluate(async()=>{
   const j=async(u)=>{try{const res=await fetch(u,{credentials:'include'});return {status:res.status,text:(await res.text()).slice(0,250)};}catch(e){return {error:String(e)};}};
   const school='018f0000-0000-7000-9000-000000000001', fake='018f0000-0000-7000-9000-000000000099';
   return {
     rosterOwn:await j(`/api/v1/schools/${school}/roster?page=1&limit=20&role=student`),
     rosterFakeSchool:await j(`/api/v1/schools/${fake}/roster?page=1&limit=20&role=student`),
     classesOwn:await j(`/api/v1/schools/${school}/classes?page=1&limit=100`),
     classesFake:await j(`/api/v1/schools/${fake}/classes?page=1&limit=100`),
     context:await j('/api/v1/schools/context'),
   };
 });
 await ctx.close(); await new Promise(r=>setTimeout(r,500));
}
console.log(JSON.stringify(out,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-34.json',{out,events});
await browser.close();
