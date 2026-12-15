import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const out={};
// public home
{
 const {ctx,page}=await newPage(browser,'public');
 await page.goto(BASE+'/',{waitUntil:'networkidle'}).catch(()=>{});
 await page.waitForTimeout(1200);
 out.publicHome=await dump(page); await shot(page,'public-home');
 await ctx.close();
}
for(const role of ['admin','student']){
 const {ctx,page}=await newPage(browser,role);
 const r=await login(page,role+'@almeaa.com');
 out[role+'Login']=r;
 await shot(page,role+'-after-login');
 await ctx.close();
}
out.events=events;
save('01-recon.json',out);
console.log(JSON.stringify({public:{url:out.publicHome.url,headings:out.publicHome.headings,links:out.publicHome.links.slice(0,40),buttons:out.publicHome.buttons},admin:{url:out.adminLogin.after.url,headings:out.adminLogin.after.headings,links:out.adminLogin.after.links,buttons:out.adminLogin.after.buttons,body:out.adminLogin.after.bodyStart},student:{url:out.studentLogin.after.url,headings:out.studentLogin.after.headings,links:out.studentLogin.after.links,buttons:out.studentLogin.after.buttons,body:out.studentLogin.after.bodyStart},events},null,2));
await browser.close();
