import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'admin');
for(let a=0;a<3;a++){ try{ await login(page,'<redacted-email>'); break; }catch(e){ console.log('login retry',a,String(e).slice(0,100)); await page.goto('http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);} } await page.waitForTimeout(5000);
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(1500);
await page.locator('input[placeholder*="ابحث بالاسم"]').fill('SCH-LC1-01'); await page.waitForTimeout(1200);
await clickText(page,'فتح مساحة العمل التشغيلية'); await page.waitForTimeout(1500);
await clickText(page,/الفصول وكشف الطلاب/); await page.waitForTimeout(1200);
const out={};
async function addClass(name){
  await clickText(page,'فصل جديد'); await page.waitForTimeout(800);
  let d=await dump(page);
  console.log('CLASS FORM INPUTS',JSON.stringify(d.inputs)); console.log('BTNS',d.buttons.slice(-12).join(' | '));
  console.log('BODY tail',d.bodyStart.slice(-900));
  const inp=page.locator('input[placeholder*="أول ثانوي"]').first();
  if(await inp.count()) await inp.fill(name); else await page.locator('input[type=text]').last().fill(name);
  await shot(page,'phase1-a-10-class-form-'+name.slice(-1));
  console.log('add class',name,await clickText(page,'إضافة الفصل')); await page.waitForTimeout(2200);
  d=await dump(page); console.log('after class body',d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+900));
  return d;
}
out.classA=brief(await addClass('فصل LC1-أ'));
out.classB=brief(await addClass('فصل LC1-ب'));
await shot(page,'phase1-a-10-classes-created');
// add students
async function addStudent(name,email,className){
  await clickText(page,'إضافة طالب'); await page.waitForTimeout(900);
  let d=await dump(page);
  console.log('STUDENT FORM',name,'INPUTS',JSON.stringify(d.inputs)); console.log('BTNS',d.buttons.slice(-12).join(' | '));
  console.log('BODY tail',d.bodyStart.slice(-1100));
  const nameInp=page.locator('input[placeholder*="خالد"]').first();
  if(await nameInp.count()) await nameInp.fill(name);
  await page.locator('input[type=email]').last().fill(email);
  // class select if any
  const sels=page.locator('select');
  for(let i=0;i<await sels.count();i++){
    const opts=await sels.nth(i).locator('option').allInnerTexts();
    console.log('select',i,JSON.stringify(opts));
    const m=opts.find(o=>o.includes(className));
    if(m){ await sels.nth(i).selectOption({label:m}); console.log('selected class',m); }
  }
  await shot(page,'phase1-a-10-student-form-'+email.split('@')[0]);
  console.log('register',email,await clickText(page,'تسجيل الطالب')); await page.waitForTimeout(2600);
  d=await dump(page); await shot(page,'phase1-a-10-student-added-'+email.split('@')[0]);
  console.log('AFTER',email,d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+1100));
  console.log('toast/head',d.bodyStart.slice(0,400));
  return {body:d.bodyStart,buttons:d.buttons};
}
out.s1=await addStudent('طالب LC1 الأول التجريبي','<redacted-email>','فصل LC1-أ');
out.s2=await addStudent('طالب LC1 الثاني التجريبي','<redacted-email>','فصل LC1-أ');
out.s3=await addStudent('طالب LC1 الثالث التجريبي','<redacted-email>','فصل LC1-ب');
let d=await dump(page); await shot(page,'phase1-a-10-roster-final');
console.log('FINAL ROSTER',d.bodyStart.slice(d.bodyStart.indexOf('إدارة الفصول'),d.bodyStart.indexOf('إدارة الفصول')+1500));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-10-classes-students.json',{out,events});
await browser.close();
