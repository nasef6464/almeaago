import {launch,newPage,login,save,events,BASE} from './lib.mjs';
// API-direct read negatives vs a REAL other school (LC1), documented as such
const browser=await launch(); const log={};
for(const role of ['director','teacher','supervisor']){
 const {ctx,page}=await newPage(browser,'c-other-'+role);
 try{
  await login(page,role+'@almeaa.com'); await page.waitForTimeout(2000);
  log[role]=await page.evaluate(async()=>{
    const other='01a26c0d-f6fd-79f1-bf84-df964849269a';
    const out={};
    for(const [n,u] of [['rosterOtherReal',`/api/v1/schools/${other}/roster?page=1&limit=20&role=student`],['classesOtherReal',`/api/v1/schools/${other}/classes?page=1&limit=100`]]){
      const r=await fetch(u,{credentials:'include'}); out[n]={status:r.status,body:(await r.text()).slice(0,250)};
    } return out;
  });
 }catch(e){ log[role+'Error']=String(e).slice(0,400); }
 await ctx.close().catch(()=>{});
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-27-other-school-real.json',log);
console.log(JSON.stringify(log,null,1).slice(0,2500));
await browser.close();
