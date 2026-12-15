import {launch,newPage,loginE,dump,shot,save,events,BASE} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-setup');
const log={steps:[],calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){let b='';try{b=(await r.text()).slice(0,250)}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const body=async()=>await page.locator('body').innerText();
const step=(n,ok,note)=>{log.steps.push({n,ok,note});console.log(n,ok,note||'');};
await loginE(page,'<redacted-email>');
// P3 path
await page.locator('a[href="/admin-dashboard/taxonomy"]').first().click(); await page.waitForTimeout(2400);
if(!(await body()).includes('P3 SAMAR-TEST')){
 await page.getByRole('button',{name:/إضافة مسار جديد/}).first().click(); await page.waitForTimeout(900);
 await page.getByLabel('اسم المسار الجديد').fill('مسار P3 SAMAR-TEST');
 await page.getByLabel('كود المسار الجديد').fill('P3SAMAR');
 const cbs=page.locator('input[type=checkbox]');
 for(let i=0;i<await cbs.count();i++){ if(!(await cbs.nth(i).isChecked())) await cbs.nth(i).check().catch(()=>{}); }
 await page.locator('textarea').last().fill('مسار P3 لفحص أنظمة المحتوى');
 await page.getByRole('button',{name:'إنشاء المسار',exact:true}).click(); await page.waitForTimeout(2800);
}
step('path-create',(await body()).includes('P3 SAMAR-TEST'));
await shot(page,'phase2-e-01-path');
// select path, add subject
const pb=page.getByRole('button',{name:/P3 SAMAR-TEST/}).first(); if(await pb.count()){await pb.click();await page.waitForTimeout(1800);}
if(!(await body()).includes('مادة P3')){
 await page.getByRole('button',{name:'إضافة مادة',exact:true}).first().click(); await page.waitForTimeout(900);
 await page.locator('input[placeholder*="القدرات الكمي"]').fill('مادة P3 SAMAR-TEST');
 await page.locator('input[placeholder*="QUANT"]').fill('P3SUBJ');
 await page.getByRole('button',{name:'حفظ المادة',exact:true}).click(); await page.waitForTimeout(2600);
}
step('subject-create',(await body()).includes('مادة P3'));
await shot(page,'phase2-e-01-subject');
// skill + subskill recon
await page.locator('a[href="/admin-dashboard?tab=skills"]').first().click(); await page.waitForTimeout(2400);
log.skillsButtons=(await dump(page)).buttons;
if(!(await body()).includes('مهارة P3')){
 await page.getByRole('button',{name:/إضافة مهارة رئيسة/}).click(); await page.waitForTimeout(900);
 await page.getByLabel('مادة المهارة').selectOption({label:'مادة P3 SAMAR-TEST'});
 await page.getByLabel('كود المهارة').fill('P3SKILL');
 await page.getByLabel('اسم المهارة').fill('مهارة P3 SAMAR-TEST');
 await page.getByLabel('وصف المهارة').fill('مهارة P3 لفحص المحتوى');
 await page.getByRole('button',{name:'حفظ المهارة',exact:true}).click(); await page.waitForTimeout(2600);
}
step('skill-create',(await body()).includes('مهارة P3'));
log.skillsAfter={buttons:(await dump(page)).buttons,tail:(await body()).slice(-1500)};
await shot(page,'phase2-e-01-skill');
// lesson form recon (types, media)
await page.locator('a[href="/admin-dashboard/content?tab=lessons"]').first().click(); await page.waitForTimeout(2400);
await page.getByRole('button',{name:/إضافة درس جديد/}).click(); await page.waitForTimeout(1200);
let d=await dump(page);
log.lessonForm={inputs:d.inputs,buttons:d.buttons.slice(-30),tail:(await body()).slice(-2000),fileInputs:await page.locator('input[type=file]').count()};
console.log('lesson inputs',JSON.stringify(d.inputs));
await shot(page,'phase2-e-01-lesson-form');
await page.keyboard.press('Escape'); await page.waitForTimeout(600);
// foundation form recon
await page.locator('a[href="/admin-dashboard/content?tab=foundation"]').first().click(); await page.waitForTimeout(2400);
log.foundationList=(await body()).slice(-1200);
await page.getByRole('button',{name:/إضافة موضوع/}).first().click(); await page.waitForTimeout(1200);
d=await dump(page);
log.topicForm={inputs:d.inputs,buttons:d.buttons.slice(-30),tail:(await body()).slice(-2500)};
console.log('topic inputs',JSON.stringify(d.inputs));
await shot(page,'phase2-e-01-topic-form');
await page.keyboard.press('Escape'); await page.waitForTimeout(600);
// library tab recon
await page.locator('a[href="/admin-dashboard/content?tab=library"]').first().click(); await page.waitForTimeout(2600);
d=await dump(page);
log.library={buttons:d.buttons,inputs:d.inputs,tail:(await body()).slice(-3000),fileInputs:await page.locator('input[type=file]').count()};
console.log('library buttons',JSON.stringify(d.buttons));
console.log('library tail',log.library.tail);
await shot(page,'phase2-e-01-library');
// question form recon
await page.locator('a[href="/admin-dashboard/questions"]').first().click(); await page.waitForTimeout(2800);
await page.getByRole('button',{name:'سؤال جديد',exact:true}).click(); await page.waitForTimeout(1600);
d=await dump(page);
log.questionForm={inputs:d.inputs,buttons:d.buttons,tail:(await body()).slice(-3000),fileInputs:await page.locator('input[type=file]').count()};
console.log('q inputs',JSON.stringify(d.inputs));
await shot(page,'phase2-e-01-question-form');
await page.keyboard.press('Escape'); await page.waitForTimeout(600);
// assessments recon: modes
await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(2800);
d=await dump(page);
log.assessmentsList={buttons:d.buttons.slice(0,60),tail:(await body()).slice(-2000)};
await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(1800);
d=await dump(page);
log.assessmentNew={buttons:d.buttons,inputs:d.inputs,tail:(await body()).slice(-3000)};
console.log('assess new buttons',JSON.stringify(d.buttons));
await shot(page,'phase2-e-01-assessment-new');
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase2-e-01.json',log);
await browser.close();
