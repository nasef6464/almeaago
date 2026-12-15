import {launch,newPage,dump,shot,events,login,save,brief,evSummary} from './part2-lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'director');
const r=await login(page,'<redacted-email>');
await shot(page,'p2-director-landing');
console.log(JSON.stringify(brief(r.after),null,1));
console.log('EV',JSON.stringify(evSummary(events),null,1));
save('part2-01-director.json',{after:brief(r.after),events});
await browser.close();
