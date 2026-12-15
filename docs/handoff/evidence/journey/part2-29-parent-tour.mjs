import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'parent');
await login(page,'<redacted-email>');
const out={};
for(const t of ['نتائج الأبناء','المهارات الضعيفة','تقرير الأسبوع','الموافقات','متابعة الأبناء']){
  console.log('TAB',t,await clickText(page,new RegExp(t.slice(0,10)))); await page.waitForTimeout(1200);
  const d=await dump(page); await shot(page,'p2-parent-'+t.slice(0,10).replace(/\s/g,'-'));
  out[t]=brief(d); console.log(d.bodyStart.slice(d.bodyStart.indexOf('متابعة الأبناء ببساطة'),d.bodyStart.indexOf('متابعة الأبناء ببساطة')+2000));
  console.log('BTNS',d.buttons.slice(6).join(' | ')); console.log('INPUTS',JSON.stringify(d.inputs).slice(0,700));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-29.json',{out,events});
await browser.close();
