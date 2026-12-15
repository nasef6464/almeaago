import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText,brief} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,350)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const r=await login(page,'<redacted-email>');
out.landing=brief(r.after); await dshot(page,'phase2-d-19-coach-landing');
console.log('LANDING',r.after.url,'\n',r.after.bodyStart.slice(0,2000));
console.log('account menu',await clickText(page,/حسابي/,false,2000));
let d=await dump(page); out.accountMenu=brief(d); await dshot(page,'phase2-d-19-coach-menu');
console.log('MENU links',d.links.map(l=>l.t+'->'+l.href).join(' | '));
console.log('MENU btns',d.buttons.slice(0,25).join(' | '));
// manual admin dashboard (known only route)
await page.goto(BASE+'/admin-dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
d=await dump(page); out.adminDash=brief(d); await dshot(page,'phase2-d-19-coach-admin-dash');
console.log('ADMIN DASH',d.url,'\n',d.bodyStart.slice(0,2200));
console.log('links',d.links.map(l=>l.t+'->'+l.href).join(' | '));
// questions section
console.log('questions section',await clickText(page,/مركز بنك الأسئلة|بنك الأسئلة/,false,3500));
let body=await bodyText(page); out.questionsList={url:page.url(),tail:body.slice(-3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-19-coach-questions');
console.log('QUESTIONS',page.url(),'\n',body.slice(-2400));
// create P2 question in scope
console.log('new q',await clickText(page,/سؤال جديد/,false,2500));
await page.getByLabel('كود السؤال الجديد').fill('P2-Q1');
await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار القدرات العامة'}); await page.waitForTimeout(800);
await page.getByLabel('مادة السؤال الجديد').selectOption({label:'الكمي'}); await page.waitForTimeout(1200);
const skill=page.getByLabel('المهارة الرئيسية للسؤال');
console.log('skill opts',await skill.locator('option').allTextContents());
if((await skill.locator('option').count())>1) await skill.selectOption({index:1});
await page.getByLabel('نص السؤال الجديد').fill('سؤال P2 من المدرب: ما ناتج 7 + 8؟');
for(let i=1;i<=4;i++) await page.locator(`input[placeholder="محتوى الخيار ${i}"]`).fill(String(12+i));
await page.locator('input[type=radio]').nth(2).check(); // 15
const expl=page.locator('textarea[placeholder*="الشرح وتوضيح"]').first();
if(await expl.count()) await expl.fill('لأن 7+8=15. P2');
await dshot(page,'phase2-d-19-coach-q-filled');
console.log('save draft',await clickText(page,/حفظ السؤال كمسودة/,false,4000));
body=await bodyText(page); out.afterSave={tail:body.slice(-3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-19-coach-q-saved');
console.log('AFTER SAVE\n',body.slice(-2400));
// open detail + send review
console.log('open detail',await clickText(page,/فتح وتفاصيل/,false,3000));
body=await bodyText(page); console.log('DETAIL tail\n',body.slice(-1600));
console.log('send review',await clickText(page,/إرسال للمراجعة/,false,3500));
body=await bodyText(page); out.afterReview={tail:body.slice(-3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-19-coach-q-review');
console.log('AFTER REVIEW\n',body.slice(-2400));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-19-coach-landing-question.json',{out,events});
await browser.close();
