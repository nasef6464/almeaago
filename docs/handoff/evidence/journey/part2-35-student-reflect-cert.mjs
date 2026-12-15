import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const browser=await launch(); const out={};
{const {ctx,page}=await newPage(browser,'student');
 await login(page,'<redacted-email>');
 console.log('school exams',await clickText(page,/الاختبارات المدرسية/)); await page.waitForTimeout(1500);
 let d=await dump(page); await shot(page,'p2-student-school-exams'); out.studentExams=brief(d);
 console.log(d.bodyStart.slice(-1400));
 await ctx.close();}
{const {ctx,page}=await newPage(browser,'newstudent');
 try{const r=await login(page,'<redacted-email>'); out.newStudent=brief(r.after); console.log('NEW STUDENT',r.after.url,r.after.bodyStart.slice(-800));}catch(e){console.log('new student err',String(e).slice(0,200));}
 await ctx.close();}
{const {ctx,page}=await newPage(browser,'teacher-cert');
 await login(page,'<redacted-email>');
 await clickText(page,/شهادات التقدير/);
 console.log('cert',await clickText(page,/إنشاء شهادة تقدير الآن/)); await page.waitForTimeout(1500);
 let d=await dump(page); await shot(page,'p2-teacher-cert'); out.cert=brief(d);
 console.log(d.bodyStart.slice(-1800)); console.log('INPUTS',JSON.stringify(d.inputs).slice(0,900));
 await ctx.close();}
console.log('EV',JSON.stringify(evSummary(events)));
save('part2-35.json',{out,events});
await browser.close();
