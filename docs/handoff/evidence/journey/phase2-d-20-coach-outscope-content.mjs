import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,350)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/questions',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
// out of scope
console.log('new q',await clickText(page,/سؤال جديد/,false,2500));
await page.getByLabel('كود السؤال الجديد').fill('P2-OUT');
await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار التحصيلي العلمي'}); await page.waitForTimeout(800);
const subj=page.getByLabel('مادة السؤال الجديد'); console.log('subj opts',await subj.locator('option').allTextContents());
await subj.selectOption({index:1}); await page.waitForTimeout(1200);
const skill=page.getByLabel('المهارة الرئيسية للسؤال'); console.log('skill opts',await skill.locator('option').allTextContents());
if((await skill.locator('option').count())>1) await skill.selectOption({index:1});
await page.getByLabel('نص السؤال الجديد').fill('سؤال P2 خارج النطاق: ما ناتج 1+1؟');
for(let i=1;i<=4;i++){const l=page.locator(`input[placeholder="محتوى الخيار ${i}"]`); if(await l.count()) await l.fill(String(i));}
await page.locator('input[type=radio]').nth(1).check();
await dshot(page,'phase2-d-20-coach-out-filled');
console.log('save out',await clickText(page,/حفظ السؤال كمسودة/,false,4000));
let body=await bodyText(page); out.outScope={tail:body.slice(-2500),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-20-coach-out-result');
console.log('OUT RESULT\n',body.slice(-2000));
// content section
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
body=await bodyText(page); out.content={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,60),inputs:(await dump(page)).inputs.slice(0,30)};
await dshot(page,'phase2-d-20-coach-content');
console.log('CONTENT',page.url(),'\n',body.slice(0,3000));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// assessments section
await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
body=await bodyText(page); out.assessments={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-20-coach-assessments');
console.log('ASSESSMENTS',page.url(),'\n',body.slice(0,3000));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// notifications section
await page.goto(BASE+'/admin-dashboard/notifications',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
body=await bodyText(page); out.notifications={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-20-coach-notifications');
console.log('NOTIFICATIONS',page.url(),'\n',body.slice(0,2200));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-20-coach-outscope-content.json',{out,events});
await browser.close();
