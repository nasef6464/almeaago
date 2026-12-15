import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>');
await clickText(page,/تشغيل المدارس/);
console.log('open ws',await clickText(page,'فتح مساحة العمل التشغيلية'));
let d=await dump(page); await shot(page,'p2-admin-school-ws');
console.log(d.bodyStart.slice(0,3500)); console.log('BTNS',d.buttons.join(' | '));
save('part2-04.json',{d:brief(d),events}); console.log('EV',JSON.stringify(evSummary(events)));
await browser.close();
