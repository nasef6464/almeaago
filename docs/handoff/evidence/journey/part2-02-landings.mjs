import {launch,newPage,dump,shot,events,login,save,brief,evSummary} from './part2-lib.mjs';
const browser=await launch(); const out={};
for(const role of ['teacher','coach','supervisor','parent','student']){
  const {ctx,page}=await newPage(browser,role);
  const r=await login(page,role+'@almeaa.com');
  await shot(page,'p2-'+role+'-landing');
  out[role]=brief(r.after);
  console.log('===',role,r.after.url); console.log(r.after.bodyStart.slice(0,1500));
  console.log('BTNS',r.after.buttons.join(' | '));
  await ctx.close();
}
console.log('EV',JSON.stringify(evSummary(events),null,1));
save('part2-02-landings.json',{out,events});
await browser.close();
