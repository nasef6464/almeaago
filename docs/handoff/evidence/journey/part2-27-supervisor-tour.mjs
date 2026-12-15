import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'supervisor');
await login(page,'<redacted-email>');
let d=await dump(page); console.log('LAND',d.bodyStart.slice(-1500)); console.log('BTNS',d.buttons.join(' | ')); console.log('LINKS',JSON.stringify(d.links.slice(-15)));
const tabs=['الطلاب والحصص','تعلم الطلاب وجاهزيتهم','الحصص المباشرة','الاختبارات والمراقبة','المهارات والتقارير','لوحة الإشراف'];
const out={};
for(const t of tabs){
  console.log('TAB',t,await clickText(page,new RegExp(t.slice(0,12)))); await page.waitForTimeout(1200);
  d=await dump(page); await shot(page,'p2-supervisor-'+t.slice(0,10).replace(/\s/g,'-'));
  out[t]=brief(d); console.log('URL',d.url); console.log(d.bodyStart.slice(-1700)); console.log('BTNS',d.buttons.slice(-18).join(' | '));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-27.json',{out,events});
await browser.close();
