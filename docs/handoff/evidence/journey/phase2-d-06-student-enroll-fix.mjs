import {launch,newPage,dump,events,BASE,login,save,brief,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'p2-student-enroll2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
await login(page,'<redacted-email>'); await page.waitForTimeout(1200);
await page.locator('a[href="/dashboard?tab=paths"]').first().click(); await page.waitForTimeout(2800);
for(const [idx,label] of [[2,'SAMAR'],[0,'قدرات']]){
  const btns=page.locator('button').filter({hasText:/^تسجيل في المسار$/});
  console.log(label,'enroll btns',await btns.count());
  if(await btns.count()>idx){ await btns.nth(idx).click(); await page.waitForTimeout(1600); }
  const sels=page.locator('select:visible');
  const vals=[]; for(let i=0;i<await sels.count();i++){ vals.push(await sels.nth(i).evaluate(e=>e.options[e.selectedIndex]?.text)); }
  console.log(label,'preselected visible selects',vals);
  out['preselect_'+label]=vals;
  await dshot(page,'phase2-d-06-enroll-'+label);
  console.log(label,'confirm',await clickText(page,'تأكيد التسجيل',true,3500));
  const body=await bodyText(page);
  const msg=body.match(/تم حفظ تسجيلك[^\n]*/)?.[0]||'';
  step('enroll-'+label,!!msg,msg);
  await dshot(page,'phase2-d-06-after-'+label);
}
const body=await bodyText(page); out.pathsFinal=body.slice(-2600);
console.log('FINAL tail:\n',body.slice(-2000));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-06-student-enroll-fix.json',{out,events});
await browser.close();
