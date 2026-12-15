import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'director');
const r=await login(page,'<redacted-email>');
await shot(page,'p2-director-after-grant');
console.log(r.after.bodyStart.slice(0,3000)); console.log('BTNS',r.after.buttons.join(' | '));
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-07.json',{d:brief(r.after),events});
await browser.close();
