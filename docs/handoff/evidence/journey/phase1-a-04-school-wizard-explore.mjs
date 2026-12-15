import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(1500);
await clickText(page,'إضافة مدرسة جديدة');
const out={};
await page.locator('input[placeholder*="دار العلوم"]').fill('مدرسة LC1 التجريبية');
await page.locator('input[placeholder*="SCH-DAR"]').fill('SCH-LC1-01');
// remaining text inputs in modal: stage, city (last two visible text inputs)
const texts=page.locator('input[type=text]');
const n=await texts.count(); console.log('text inputs',n);
await texts.nth(n-2).fill('ثانوي'); await texts.nth(n-1).fill('الرياض');
for(let step=2;step<=4;step++){
  console.log('next to',step,await clickText(page,'التالي'));
  await page.waitForTimeout(1200);
  let d=await dump(page); await shot(page,`phase1-a-04-wizard-step${step}`);
  const labels=await page.evaluate(()=>[...document.querySelectorAll('label')].map(l=>l.innerText.trim().replace(/\s+/g,' ')).filter(Boolean));
  console.log(`STEP${step} BTNS`,d.buttons.join(' | '));
  console.log(`STEP${step} INPUTS`,JSON.stringify(d.inputs));
  console.log(`STEP${step} LABELS`,JSON.stringify(labels));
  console.log(`STEP${step} BODYtail`,d.bodyStart.slice(d.bodyStart.indexOf('إضافة مدرسة جديدة للشراكات')));
  out['step'+step]={d:brief(d),body:d.bodyStart,labels};
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-04-wizard-explore.json',{out,events});
await browser.close();
