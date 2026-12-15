import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const out={};
for(const sec of ['إدارة المحتوى التعليمي','مركز بنك الأسئلة','مركز الاختبارات','مركز الإشعارات']){
  const {ctx,page}=await newPage(browser,'coach-'+sec);
  try{
    await login(page,'<redacted-email>');
    await page.goto(BASE+'/admin-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
    console.log(sec,'click',await clickText(page,sec)); await page.waitForTimeout(1500);
    const d=await dump(page); await shot(page,'p2-coach-'+sec.slice(0,10).replace(/\s/g,'-'));
    out[sec]=brief(d); console.log('URL',d.url); console.log(d.bodyStart.slice(-1600)); console.log('BTNS',d.buttons.slice(-20).join(' | '));
  }catch(e){console.log(sec,'ERR',String(e).slice(0,200));}
  await ctx.close(); await new Promise(r=>setTimeout(r,600));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-21.json',{out,events});
await browser.close();
