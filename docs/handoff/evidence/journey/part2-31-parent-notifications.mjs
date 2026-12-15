import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'parent');
await login(page,'<redacted-email>');
console.log('bell',await clickText(page,/الإشعارات/)); await page.waitForTimeout(2000);
let d=await dump(page); await shot(page,'p2-parent-notifications');
console.log(d.bodyStart.slice(0,2200)); console.log('BTNS',d.buttons.join(' | ')); console.log('LINKS',JSON.stringify(d.links.slice(-12)));
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-31.json',{d:brief(d),events});
await browser.close();
