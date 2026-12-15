import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'teacher');
await login(page,'<redacted-email>');
console.log('start class',await clickText(page,/بدء حصة ذكية فورية/));
let d=await dump(page); await shot(page,'p2-teacher-classroom-start');
console.log('URL',d.url); console.log(d.bodyStart.slice(-2200)); console.log('INPUTS',JSON.stringify(d.inputs).slice(0,1000)); console.log('BTNS',d.buttons.slice(-20).join(' | '));
save('part2-18a.json',{d:brief(d),events});
console.log('EV',JSON.stringify(evSummary(events)));
await browser.close();
