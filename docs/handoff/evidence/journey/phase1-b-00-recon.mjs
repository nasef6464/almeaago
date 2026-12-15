import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={};
async function tour(email,label,paths){
  const {ctx,page}=await newPage(browser,label);
  try{
    await login(page,email); log[label]={landing:page.url(),dump:await dump(page)};
    for(const p of paths){
      await page.goto(BASE+p,{waitUntil:'domcontentloaded'}).catch(()=>{});
      await page.waitForTimeout(2800);
      const d=await dump(page);
      log[label][p]={url:page.url(),headings:d.headings,buttons:d.buttons,body:d.bodyStart};
      await shot(page,`phase1-b-recon-${label}-${p.replace(/\W+/g,'_').slice(0,40)}`);
    }
  }catch(e){ log[label]={error:String(e).slice(0,500)}; }
  await ctx.close();
}
await tour('<redacted-email>','admin',['/admin-dashboard/assessments']);
await tour('<redacted-email>','teacher',['/school-teacher-dashboard']);
await tour('<redacted-email>','coach',['/admin-dashboard/assessments']);
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-b-00-recon.json',log);
console.log(JSON.stringify(log,null,1).slice(0,12000));
await browser.close();
