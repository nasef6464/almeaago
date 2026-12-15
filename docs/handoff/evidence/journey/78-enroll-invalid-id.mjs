import {launch,newPage,login,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'neg-enroll-id');
const log={};
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
log.checks=await page.evaluate(async()=>{
  const out={};
  // fresh login to obtain csrf token (value never leaves page / never logged)
  const lr=await fetch('/api/v1/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'<redacted-email>',password:'<redacted>'})});
  const lj=await lr.json().catch(()=>({}));
  const csrf=lj.csrfToken||'';
  out.loginStatus=lr.status; out.hasCsrf=Boolean(csrf);
  const post=async(name,url,body={})=>{
    const r=await fetch(url,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)});
    out[name]={status:r.status,body:(await r.text()).slice(0,300)};
  };
  await post('enrollInvalidFormat','/api/v1/courses/not-a-valid-id/enroll');
  await post('enrollUuidNotFound','/api/v1/courses/018f0000-0000-7000-a000-000000000099/enroll');
  await post('joinInvalidFormat','/api/v1/courses/not-a-valid-id/join');
  return out;
});
console.log(JSON.stringify(log.checks,null,1));
log.events=events.filter(e=>e.type!=='reqfailed');
save('78-enroll-id.json',log);
await browser.close();
