import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-recon');
const log={steps:[{n:'path/subject/skill P3 created (script01, DB verified)',ok:true}],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-01.json',log);};
try{
 await loginE(page,'<redacted-email>');
 // skills page: subskill?
 await nav(page,'/admin-dashboard?tab=skills');
 log.skills={buttons:(await dump(page)).buttons,tail:(await body(page)).slice(-1800)};
 console.log('skills buttons',JSON.stringify(log.skills.buttons)); flush();
 // lesson form
 await nav(page,'/admin-dashboard/content?tab=lessons');
 await page.getByRole('button',{name:/إضافة درس جديد/}).click(); await page.waitForTimeout(1400);
 let d=await dump(page);
 log.lessonForm={inputs:d.inputs,buttons:d.buttons.slice(-30),tail:(await body(page)).slice(-2200),fileInputs:await page.locator('input[type=file]').count()};
 console.log('lesson inputs',JSON.stringify(d.inputs));
 await shot(page,'phase2-e-01-lesson-form'); flush();
 await closeModal(page);
 // foundation form
 await nav(page,'/admin-dashboard/content?tab=foundation');
 log.foundationList=(await body(page)).slice(-1000);
 await page.getByRole('button',{name:/إضافة موضوع/}).first().click(); await page.waitForTimeout(1400);
 d=await dump(page);
 log.topicForm={inputs:d.inputs,buttons:d.buttons.slice(-30),tail:(await body(page)).slice(-2600)};
 console.log('topic inputs',JSON.stringify(d.inputs));
 await shot(page,'phase2-e-01-topic-form'); flush();
 await closeModal(page);
 // library
 await nav(page,'/admin-dashboard/content?tab=library',3200);
 d=await dump(page);
 log.library={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3200),fileInputs:await page.locator('input[type=file]').count()};
 console.log('library buttons',JSON.stringify(d.buttons)); console.log('library tail',log.library.tail);
 await shot(page,'phase2-e-01-library'); flush();
 // question form
 await nav(page,'/admin-dashboard/questions',3200);
 await page.getByRole('button',{name:'سؤال جديد',exact:true}).click(); await page.waitForTimeout(1800);
 d=await dump(page);
 log.questionForm={inputs:d.inputs,buttons:d.buttons,tail:(await body(page)).slice(-3200),fileInputs:await page.locator('input[type=file]').count()};
 console.log('q inputs',JSON.stringify(d.inputs));
 await shot(page,'phase2-e-01-question-form'); flush();
 await closeModal(page);
 // assessments new
 await nav(page,'/admin-dashboard/assessments',3200);
 d=await dump(page); log.assessmentsList={buttons:d.buttons.slice(0,70),tail:(await body(page)).slice(-1500)};
 await page.getByRole('button',{name:/اختبار جديد/}).first().click(); await page.waitForTimeout(2000);
 d=await dump(page);
 log.assessmentNew={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-3200)};
 console.log('assess new buttons',JSON.stringify(d.buttons));
 await shot(page,'phase2-e-01-assessment-new'); flush();
}catch(e){ log.error=String(e).slice(0,600); console.log('ERR',log.error); flush(); }
await browser.close();
