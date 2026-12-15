import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch();
const roles=['<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>'];
const out={};
for(const email of roles){
  const {ctx,page}=await newPage(browser,email);
  try{
    for(let a=0;a<2;a++){ try{ await login(page,email); break; }catch(e){ console.log(email,'login retry',String(e).slice(0,80)); await page.goto('http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);} }
    await page.waitForTimeout(4500);
    let d=await dump(page); const slug=email.split('@')[0];
    await shot(page,'phase1-a-11-'+slug);
    console.log('===',email,'URL',d.url);
    console.log('BTNS',d.buttons.join(' | ').slice(0,900));
    console.log('BODY',d.bodyStart.slice(0,1800).replace(/\n+/g,' | '));
    out[email]={url:d.url,buttons:d.buttons,body:d.bodyStart.slice(0,3500)};
  }catch(e){ console.log(email,'FAIL',String(e).slice(0,300)); out[email]={error:String(e).slice(0,300)}; }
  await ctx.close(); await new Promise(r=>setTimeout(r,800));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-11-role-landings.json',{out,events});
await browser.close();
