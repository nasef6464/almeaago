import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const out={};
async function tryRole(email,extra){
  const {ctx,page}=await newPage(browser,email);
  try{
    for(let a=0;a<3;a++){ try{ await login(page,email); break; }catch(e){ console.log(email,'retry',String(e).slice(0,80)); await page.waitForTimeout(2000);} }
    await page.waitForTimeout(5000);
    let d=await dump(page); await shot(page,'phase1-a-12-'+email.split('@')[0]);
    console.log('===',email,d.url); console.log('BTNS',d.buttons.join(' | ').slice(0,1000));
    console.log('BODY',d.bodyStart.slice(0,2200).replace(/\n+/g,' | '));
    out[email]={url:d.url,buttons:d.buttons,body:d.bodyStart.slice(0,4000)};
    if(extra) await extra(page);
  }catch(e){ console.log(email,'FAIL',String(e).slice(0,200)); out[email]={error:String(e).slice(0,200)}; }
  await ctx.close(); await new Promise(r=>setTimeout(r,1000));
}
await tryRole('<redacted-email>');
await tryRole('<redacted-email>');
await tryRole('<redacted-email>',async(page)=>{
  console.log('parent link tab',await clickText(page,'ربط ابن جديد')); await page.waitForTimeout(2000);
  let d=await dump(page); await shot(page,'phase1-a-12-parent-link-tab');
  console.log('LINK TAB INPUTS',JSON.stringify(d.inputs)); console.log('LINK BTNS',d.buttons.join(' | '));
  console.log('LINK BODY',d.bodyStart.slice(0,2500).replace(/\n+/g,' | '));
  out.parentLink={inputs:d.inputs,buttons:d.buttons,body:d.bodyStart.slice(0,4000)};
  // if input for code exists, enter student1 code 7E4A76
  const codeInp=page.locator('input').filter({hasNot:page.locator('[type=password]')});
  const inputs=page.locator('input:visible');
  console.log('visible inputs',await inputs.count());
  for(let i=0;i<await inputs.count();i++){
    const ph=await inputs.nth(i).getAttribute('placeholder');
    console.log('input',i,ph,await inputs.nth(i).getAttribute('type'));
    if(ph&&/كود|ربط|code/i.test(ph)){ await inputs.nth(i).fill('7E4A76'); console.log('filled code'); }
  }
});
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-12-teacher-coach-parentlink.json',{out,events});
await browser.close();
