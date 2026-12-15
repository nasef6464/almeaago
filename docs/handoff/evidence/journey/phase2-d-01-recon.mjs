import {launch,newPage,dump,events,BASE,login,save,brief,evSummary,clickText,dshot} from './phase2-d-lib.mjs';
const browser=await launch(); const out={};
// visitor + registration entry
{
  const {ctx,page}=await newPage(browser,'visitor');
  await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
  let d=await dump(page); out.home=brief(d); await dshot(page,'phase2-d-01-home');
  console.log('HOME btns',d.buttons.join(' | ')); console.log('HOME links',d.links.map(l=>l.t+'->'+l.href).join(' | '));
  console.log('register click',await clickText(page,/إنشاء حساب|حساب جديد|سجل|اشترك/));
  d=await dump(page); out.registerEntry=brief(d); await dshot(page,'phase2-d-01-register-entry');
  console.log('REG url',d.url); console.log(d.bodyStart.slice(0,2000)); console.log('inputs',JSON.stringify(d.inputs)); console.log('btns',d.buttons.join(' | '));
  await ctx.close();
}
for(const [label,email] of [['student-seed','<redacted-email>'],['coach','<redacted-email>'],['parent','<redacted-email>']]){
  const {ctx,page}=await newPage(browser,label);
  try{
    const r=await login(page,email);
    out[label]=brief(r.after); await dshot(page,'phase2-d-01-'+label+'-landing');
    console.log('\n==',label,r.after.url); console.log(r.after.bodyStart.slice(0,1800)); console.log('BTNS',r.after.buttons.join(' | ')); console.log('LINKS',r.after.links.map(l=>l.t+'->'+l.href).join(' | '));
  }catch(e){ out[label]={error:String(e)}; console.log(label,'ERR',String(e).slice(0,300)); }
  await ctx.close(); await new Promise(r=>setTimeout(r,500));
}
console.log('EV',JSON.stringify(evSummary(events),null,1));
save('phase2-d-01-recon.json',{out,events});
await browser.close();
