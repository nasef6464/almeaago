import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>');
await clickText(page,/تشغيل المدارس/); await clickText(page,'فتح مساحة العمل التشغيلية');
const tabs=['الفصول وكشف الطلاب','باقات الوصول والأكواد','المجتمع المدرسي والعلاقات','الاستيراد الجماعي','تقارير التسليم والجاهزية','العقد والإعدادات'];
const out={};
for(const t of tabs){
  console.log('TAB',t,await clickText(page,new RegExp(t)));
  const d=await dump(page); await shot(page,'p2-admin-tab-'+t.slice(0,12).replace(/\s/g,'-'));
  const i=d.bodyStart.indexOf('الجاهزية:'); out[t]=brief(d);
  console.log(d.bodyStart.slice(i,i+2200)); console.log('BTNS',d.buttons.slice(10).join(' | ')); console.log('INPUTS',JSON.stringify(d.inputs).slice(0,800));
}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-08.json',{out,events});
await browser.close();
