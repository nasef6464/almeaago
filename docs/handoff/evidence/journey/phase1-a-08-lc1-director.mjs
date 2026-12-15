import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'lc1-director');
const li=await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
let d=await dump(page); await shot(page,'phase1-a-08-director-land');
console.log('LAND URL',d.url); console.log('BTNS',d.buttons.join(' | ')); console.log('LINKS',JSON.stringify(d.links.slice(0,30)));
console.log('BODY',d.bodyStart.slice(0,3500));
// search any management buttons
const mgmt=d.buttons.filter(b=>/إضافة|إنشاء|فصل|معلم|مشرف|طالب|ولي|إسناد|صلاحي/.test(b));
console.log('MGMT BUTTONS',JSON.stringify(mgmt));
const out={land:brief(d),body:d.bodyStart,mgmt};
// click each visible section/tab-like button that is not dead? list first
// try reload persistence
await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(5000);
d=await dump(page); await shot(page,'phase1-a-08-director-reload');
console.log('RELOAD URL',d.url); console.log('RELOAD BODY',d.bodyStart.slice(0,2000)); console.log('RELOAD BTNS',d.buttons.join(' | '));
out.reload={body:d.bodyStart,buttons:d.buttons};
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-08-lc1-director.json',{out,events});
await browser.close();
