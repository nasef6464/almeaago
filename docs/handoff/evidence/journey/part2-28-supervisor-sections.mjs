import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const out={};
for(const sec of ['تعلم الطلاب وجاهزيتهم','الاختبارات والتحليل','خريطة المهارات','تقارير الأداء','الحصص المباشرة','المراقبة الحية']){
  const {ctx,page}=await newPage(browser,'sup-'+sec);
  try{
    await login(page,'<redacted-email>');
    await page.goto(BASE+'/supervisor-dashboard?tab=overview',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
    console.log(sec,'click',await clickText(page,new RegExp(sec.slice(0,10)))); await page.waitForTimeout(1500);
    const d=await dump(page); await shot(page,'p2-supervisor-sec-'+sec.slice(0,8).replace(/\s/g,'-'));
    out[sec]=brief(d); console.log('URL',d.url); console.log(d.bodyStart.slice(-1300)); console.log('BTNS',d.buttons.slice(-14).join(' | '));
  }catch(e){console.log(sec,'ERR',String(e).slice(0,160));}
  await ctx.close(); await new Promise(r=>setTimeout(r,500));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-28.json',{out,events});
await browser.close();
