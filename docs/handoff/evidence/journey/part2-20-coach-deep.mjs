import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'coach');
await login(page,'<redacted-email>');
// account menu
console.log('account',await clickText(page,/حسابي/));
let d=await dump(page); await shot(page,'p2-coach-account-menu');
console.log('MENU',d.bodyStart.slice(0,1200)); console.log('LINKS',JSON.stringify(d.links)); console.log('BTNS',d.buttons.join(' | '));
save('part2-20a.json',{d:brief(d),events});
console.log('EV',JSON.stringify(evSummary(events)));
await browser.close();
