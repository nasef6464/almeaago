import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'coach');
await login(page,'<redacted-email>');
await page.goto(BASE+'/admin-dashboard/questions',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
await clickText(page,'سؤال جديد');
await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار القدرات العامة'});
await page.waitForTimeout(700);
await page.getByLabel('مادة السؤال الجديد').selectOption({label:'الكمي'});
await page.waitForTimeout(1200);
let d=await dump(page);
console.log('skill opts',JSON.stringify(d.inputs.find(i=>i.label.includes('المهارة الرئيسية للسؤال'))));
const skill=page.getByLabel('المهارة الرئيسية للسؤال');
const opts=await skill.locator('option').allTextContents(); console.log('OPTS',opts);
if(opts.length>1) await skill.selectOption({index:1});
await page.getByLabel('نص السؤال الجديد').fill('سؤال SAMAR-TEST2 من المدرب: ما ناتج ٢ + ٢؟');
const placeholders=await page.evaluate(()=>[...document.querySelectorAll('input,textarea')].map(i=>i.placeholder).filter(Boolean));
console.log('PH',placeholders);
for(const [ph,val] of [['الخيار أ','٣'],['الخيار ب','٤'],['الخيار ج','٥'],['الخيار د','٦']]){
  const loc=page.locator(`input[placeholder*="${ph}"]`).first();
  if(await loc.count()) await loc.fill(val); else console.log('missing',ph);
}
// mark correct: radios near options
const radios=page.locator('input[type=radio]'); console.log('radios',await radios.count());
await shot(page,'p2-coach-question-filled');
console.log('save',await clickText(page,'حفظ السؤال كمسودة')); await page.waitForTimeout(2500);
d=await dump(page); await shot(page,'p2-coach-question-saved');
console.log(d.bodyStart.slice(-2000)); console.log('EV',JSON.stringify(evSummary(events)));
save('part2-23.json',{d:brief(d),events});
await browser.close();
