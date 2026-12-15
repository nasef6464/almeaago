import {launch,newPage,dump,BASE,sleep,events} from './lib.mjs';
import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const browser=await launch();const out={};
async function loginUi(page,email){await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await sleep(2000);await page.locator('input[placeholder*="example.com"]').first().fill(email);await page.locator('input[type=password]').first().fill('Almeaa@2026');await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click({force:true});await sleep(3500);}
// Director whole school
{
 const {ctx,page}=await newPage(browser,'director');await loginUi(page,part1.emails.director);
 await page.goto(BASE+'/school-director-dashboard',{waitUntil:'domcontentloaded'});await sleep(3500);
 await page.getByRole('button',{name:/عرض الاختبارات/}).first().click();await sleep(3000);
 await page.getByRole('button',{name:'إنشاء اختبار',exact:true}).first().click();await sleep(2500);
 const title=`اختبار مدير مدرسة كاملة ${part1.stamp}`;
 await page.getByLabel(/عنوان الاختبار المدرسي/).fill(title);
 await page.getByLabel(/نطاق اختبار المدرسة/).selectOption('school').catch(async e=>{console.log('scope value err',e.message);await page.getByLabel(/نطاق اختبار المدرسة/).selectOption({label:'طلاب المدرسة كاملة'});});
 await page.getByLabel(/مسار الاختبار المدرسي/).selectOption(part1.ids.path);await sleep(2000);
 await page.getByLabel(/مادة الاختبار المدرسي/).selectOption(part1.ids.subject);await sleep(3000);
 let d=await dump(page);console.log('DIRECTOR BEFORE',d.bodyStart.slice(-1200));
 const checks=page.locator('input[type=checkbox]:visible');console.log('checkboxes',await checks.count());
 for(const t of ['سؤال موجه 1','سؤال موجه 2']){await page.getByText(new RegExp(t)).first().click().catch(e=>console.log('q click',t,e.message));await sleep(600);}
 d=await dump(page);console.log('DIRECTOR SELECTED',d.bodyStart.slice(-900));
 await page.getByRole('button',{name:/إنشاء ونشر للطلاب المستهدفين/}).click();await sleep(6000);
 d=await dump(page);out.director={title,after:d.bodyStart.slice(-1800),buttons:d.buttons};
 console.log('DIRECTOR AFTER',out.director.after);
 await ctx.close();
}
// Teacher create
{
 const {ctx,page}=await newPage(browser,'teacher');await loginUi(page,part1.emails.teacher);
 await page.goto(BASE+'/school-teacher-dashboard?tab=assessments',{waitUntil:'domcontentloaded'});await sleep(3500);
 await page.getByRole('button',{name:/إنشاء اختبار جديد/}).first().click();await sleep(1500);
 await page.getByRole('button',{name:/إنشاء بالمواصفات/}).first().click();await sleep(3000);
 let d=await dump(page);console.log('TEACHER MODAL',d.bodyStart.slice(-1400));
 const title=`اختبار معلم واجهة ${part1.stamp}`;
 await page.locator('input[type=text]:visible').last().fill(title);
 const selects=page.locator('select:visible');
 // modal selects are last 4: path subject class difficulty (teacher no school select)
 const n=await selects.count();console.log('teacher selects',n);
 await selects.nth(n-4).selectOption(part1.ids.path);await sleep(2000);
 await selects.nth(n-3).selectOption(part1.ids.subject);await sleep(3000);
 await selects.nth(n-2).selectOption(part1.ids.classA).catch(e=>console.log('teacher class err',e.message));
 d=await dump(page);console.log('TEACHER BEFORE SUBMIT',d.bodyStart.slice(-1200),d.buttons.slice(-8));
 const submit=page.getByRole('button',{name:/حفظ وإرسال للمراجعة|اعتماد ونشر/}).last();
 if(await submit.count()){await submit.click();await sleep(6000);}
 d=await dump(page);out.teacher={title,after:d.bodyStart.slice(-1800),buttons:d.buttons};
 console.log('TEACHER AFTER',out.teacher.after);
 await ctx.close();
}
out.events=events.filter(e=>e.type==='http');
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-ui-director-teacher.json',JSON.stringify(out,null,2));
await browser.close();
