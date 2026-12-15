import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText,BASE} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'coach');
await login(page,'<redacted-email>');
await page.goto(BASE+'/admin-dashboard/questions',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
console.log('open detail',await clickText(page,'فتح وتفاصيل'));
let d=await dump(page); console.log('TAIL',d.bodyStart.slice(-800));
console.log('send review',await clickText(page,'إرسال للمراجعة')); await page.waitForTimeout(2000);
d=await dump(page); await shot(page,'p2-coach-question-review');
console.log('TAIL2',d.bodyStart.slice(-900));
// out of scope question
await clickText(page,'سؤال جديد');
await page.getByLabel('كود السؤال الجديد').fill('SAMAR-TEST2-OUT');
await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار التحصيلي العلمي'}); await page.waitForTimeout(700);
const subj=page.getByLabel('مادة السؤال الجديد'); console.log('subj opts',await subj.locator('option').allTextContents());
await subj.selectOption({index:1}); await page.waitForTimeout(1000);
const skill=page.getByLabel('المهارة الرئيسية للسؤال'); console.log('skill opts',await skill.locator('option').allTextContents());
if((await skill.locator('option').count())>1) await skill.selectOption({index:1});
await page.getByLabel('نص السؤال الجديد').fill('سؤال SAMAR-TEST2 خارج النطاق؟');
for(let i=1;i<=4;i++){const l=page.locator(`input[placeholder="محتوى الخيار ${i}"]`); if(await l.count()) await l.fill('خ'+i);}
await page.locator('input[type=radio]').first().check();
console.log('save out',await clickText(page,'حفظ السؤال كمسودة')); await page.waitForTimeout(2500);
d=await dump(page); await shot(page,'p2-coach-question-outscope');
console.log(d.bodyStart.slice(d.bodyStart.indexOf('سؤال جديد'),d.bodyStart.indexOf('سؤال جديد')+500));
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-25.json',{d:brief(d),events});
await browser.close();
