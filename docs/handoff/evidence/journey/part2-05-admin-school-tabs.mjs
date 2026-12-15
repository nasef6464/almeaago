import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>');
await clickText(page,/تشغيل المدارس/); await clickText(page,'فتح مساحة العمل التشغيلية');
const out={};
// director permissions edit
console.log('edit director',await clickText(page,'تعديل',true));
let d=await dump(page); await shot(page,'p2-admin-director-perms');
out.perms=brief(d); console.log('PERMS BODY',d.bodyStart.slice(d.bodyStart.indexOf('العودة'),d.bodyStart.indexOf('العودة')+3000));
console.log('PERMS BTNS',d.buttons.join(' | ')); console.log('INPUTS',JSON.stringify(d.inputs));
save('part2-05.json',{out,events}); console.log('EV',JSON.stringify(evSummary(events)));
await browser.close();
