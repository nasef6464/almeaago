import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'director');
await login(page,'<redacted-email>');
let d=await dump(page); console.log('COUNTS BODY',d.bodyStart.slice(d.bodyStart.indexOf('الملخص العام'),d.bodyStart.indexOf('الملخص العام')+900));
const out={};
for(const b of ['عرض الاختبارات','تصدير التقارير']){
  console.log(b,await clickText(page,new RegExp(b))); await page.waitForTimeout(1000);
  d=await dump(page); await shot(page,'p2-director-'+b.replace(/\s/g,'-'));
  out[b]=brief(d); console.log('URL',d.url); console.log(d.bodyStart.slice(-1500)); console.log('BTNS',d.buttons.join(' | '));
  await page.goto(BASE+'/school-director-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2000);
}
// reload persistence
await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
d=await dump(page); console.log('AFTER RELOAD',d.bodyStart.slice(d.bodyStart.indexOf('الملخص العام'),d.bodyStart.indexOf('الملخص العام')+500));
// forbidden routes as human typing URL (isolation)
for(const path of ['/admin-dashboard','/admin-dashboard/schools','/school-teacher-dashboard','/supervisor-dashboard','/parent-dashboard']){
  await page.goto(BASE+path,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2200);
  d=await dump(page); out[path]=brief(d); console.log('ROUTE',path,'->',d.url,'|',d.bodyStart.replace(/\n/g,' ').slice(200,700));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-12.json',{out,events});
await browser.close();
