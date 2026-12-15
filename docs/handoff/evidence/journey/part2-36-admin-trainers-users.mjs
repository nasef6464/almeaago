import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const out={};
for(const [name,path] of [['trainers','/admin-dashboard/trainers'],['users','/admin-dashboard/users']]){
 const {ctx,page}=await newPage(browser,name);
 await login(page,'<redacted-email>');
 await page.goto(BASE+path,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
 const d=await dump(page); await shot(page,'p2-admin-'+name); out[name]=brief(d);
 console.log(name,d.url); console.log(d.bodyStart.slice(-2600)); console.log('BTNS',d.buttons.slice(-25).join(' | '));
 await ctx.close(); await new Promise(r=>setTimeout(r,500));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-36.json',{out,events});
await browser.close();
