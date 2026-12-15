import {launch,newPage,dump,shot,events,login,save,brief,evSummary,BASE} from './part2-lib.mjs';
const browser=await launch(); const out={};
const combos=[['director','/admin-dashboard'],['director','/school-teacher-dashboard'],['teacher','/admin-dashboard'],['teacher','/school-director-dashboard'],['parent','/admin-dashboard'],['coach','/admin-dashboard'],['supervisor','/admin-dashboard'],['parent','/school-director-dashboard']];
for(const [role,path] of combos){
  const {ctx,page}=await newPage(browser,role+path);
  try{
    await login(page,role+'@almeaa.com');
    await page.goto(BASE+path,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
    const d=await dump(page); out[role+path]=brief(d);
    console.log(role,path,'->',d.url,'||',d.bodyStart.replace(/\n/g,' ').slice(120,620));
  }catch(e){ console.log(role,path,'ERR',String(e).slice(0,160)); out[role+path]={error:String(e).slice(0,200)}; }
  await ctx.close(); await new Promise(r=>setTimeout(r,800));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-13.json',{out,events});
await browser.close();
