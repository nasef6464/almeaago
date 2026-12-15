import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'teacher');
await login(page,'<redacted-email>');
const tabs=['إدارة الحصص والجدول','بنك التحضير المسبق','تقارير الحصص والمهارات','رادار فجوات الفصول','التعلم والجاهزية','اختباراتي وتكليفاتي','شهادات التقدير والتحفيز','نظرة عامة'];
const out={};
for(const t of tabs){
  console.log('TAB',t,await clickText(page,new RegExp(t.slice(0,14))));
  const d=await dump(page); await shot(page,'p2-teacher-'+t.slice(0,10).replace(/\s/g,'-'));
  out[t]=brief(d);
  const i=d.bodyStart.indexOf('بدء حصة ذكية فورية');
  console.log(d.bodyStart.slice(i+20,i+1700)); console.log('BTNS',d.buttons.slice(8).join(' | ')); console.log('INPUTS',JSON.stringify(d.inputs).slice(0,600));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-14.json',{out,events});
await browser.close();
