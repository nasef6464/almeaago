import {launch,newPage,login,dump,BASE,sleep,events} from './lib.mjs';
import fs from 'node:fs';
const setup=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json','utf8'));
const browser=await launch(); const out={};
const routes={
 director:['/school-director-dashboard'],
 supervisor:['/supervisor-dashboard?tab=tests'],
 teacher:['/school-teacher-dashboard?tab=assessments'],
 stuTarget:['/dashboard?tab=school-tests','/assessment-assignments'],
 parent:['/parent-dashboard'],
};
for(const [role,paths] of Object.entries(routes)){
 const {ctx,page}=await newPage(browser,role);
 await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'}); await sleep(2000);
 await page.locator('input[placeholder*="example.com"]').first().fill(setup.emails[role]);
 await page.locator('input[type=password]').first().fill('Almeaa@2026');
 await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click({force:true}); await sleep(3500);
 const li={after:await dump(page)};
 out[role]={loginUrl:li.after.url,loginHeadings:li.after.headings,pages:[]};
 for(const p of paths){
  await page.goto(BASE+p,{waitUntil:'domcontentloaded'}); await sleep(3500);
  const d=await dump(page); out[role].pages.push({path:p,url:d.url,headings:d.headings,buttons:d.buttons.slice(0,40),body:d.bodyStart.slice(0,1800)});
  console.log(role,p,d.url,'|',d.headings.join(' / '),'| buttons:',d.buttons.slice(0,15).join('، '));
 }
 await ctx.close();
}
out.events=events;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-ui-recon.json',JSON.stringify(out,null,2));
await browser.close();
