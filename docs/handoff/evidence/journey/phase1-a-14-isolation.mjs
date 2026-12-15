import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const out={};
async function role(email,extra){
  const {ctx,page}=await newPage(browser,email);
  try{
    for(let a=0;a<3;a++){ try{ await login(page,email); break; }catch(e){ await page.waitForTimeout(2000);} }
    await page.waitForTimeout(5000);
    let d=await dump(page); await shot(page,'phase1-a-14-'+email.split('@')[0]);
    console.log('===',email,d.url);
    console.log('BODY',d.bodyStart.slice(0,2000).replace(/\n+/g,' | '));
    console.log('contains LC1B?',d.bodyStart.includes('LC1B'),'contains LC1-أ?',d.bodyStart.includes('LC1-أ'));
    out[email]={url:d.url,body:d.bodyStart.slice(0,4000),buttons:d.buttons};
    if(extra) await extra(page);
  }catch(e){ console.log(email,'FAIL',String(e).slice(0,200)); out[email]={error:String(e).slice(0,200)}; }
  await ctx.close(); await new Promise(r=>setTimeout(r,1000));
}
await role('<redacted-email>',async(page)=>{
  // dead buttons test
  for(const t of [/عرض الاختبارات/,/تصدير التقارير/]){
    const before=page.url();
    console.log('click',String(t),await clickText(page,t)); await page.waitForTimeout(2000);
    let d=await dump(page); console.log(' after url',d.url,'same?',d.url===before,'bodyHasExport',/CSV|تنزيل|تم التصدير/.test(d.bodyStart));
  }
  await shot(page,'phase1-a-14-lc1-director-after-buttons');
});
await role('<redacted-email>');
await role('<redacted-email>');
await role('<redacted-email>',async(page)=>{
  const btn=page.getByRole('button',{name:'ربط ابن جديد'}).first();
  console.log('link btn count',await btn.count());
  await btn.click(); await page.waitForTimeout(3000);
  let d=await dump(page); await shot(page,'phase1-a-14-parent-link');
  console.log('LINK INPUTS',JSON.stringify(d.inputs));
  console.log('LINK BODY',d.bodyStart.slice(0,2500).replace(/\n+/g,' | '));
  out.parentLink={inputs:d.inputs,body:d.bodyStart.slice(0,4000)};
});
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-14-isolation.json',{out,events});
await browser.close();
