import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(2000);
console.log('add school',await clickText(page,'إضافة مدرسة جديدة'));
let d=await dump(page); await shot(page,'phase1-a-03-school-form');
console.log('URL',d.url); console.log('BTNS',d.buttons.join(' | '));
console.log('INPUTS',JSON.stringify(d.inputs,null,1));
console.log('BODY tail',d.bodyStart.slice(-2500));
// labels around inputs
const labels=await page.evaluate(()=>[...document.querySelectorAll('label')].map(l=>l.innerText.trim().replace(/\s+/g,' ')).filter(Boolean));
console.log('LABELS',JSON.stringify(labels));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-03-school-form.json',{d:brief(d),body:d.bodyStart,labels,events});
await browser.close();
