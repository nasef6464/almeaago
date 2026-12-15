import fs from 'node:fs';
import {launch,newPage,dump,BASE,sleep,events,shot} from './lib.mjs';
async function login(page,email){await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await sleep(2000);const emailInput=page.locator('input[placeholder*="example.com"],input[type=email]').first();const passInput=page.locator('input[type=password]').first();await emailInput.fill(email);await passInput.fill(PASS);await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();await sleep(3500);}
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const stamp=Date.now().toString(36);
const out={stamp,startedAt:new Date().toISOString(),steps:[],ids:{},ui:{}};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,600)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,220)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,600)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{email,call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,loginStatus:lr.status,user:lr.json?.user};}
const admin=await session('<redacted-email>');
step('setup admin login',admin.loginStatus===200,admin.loginStatus);
let r=await admin.call('POST','/api/v1/schools',{name:`مدرسة حصة ذكية ${stamp}`,code:`SC-${stamp}`},admin.csrf);
const schoolId=r.json?.school?.id;
await admin.call('PUT',`/api/v1/schools/${schoolId}/contract`,{status:'active',modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','SMART_CLASSROOM']},admin.csrf);
r=await admin.call('POST',`/api/v1/schools/${schoolId}/classes`,{name:'فصل الحصة الذكية'},admin.csrf);
const classId=r.json?.class?.id;
async function makeUser(name,role,extra={}){const email=`sc-${name}-${stamp}@example.test`;const rr=await admin.call('POST','/api/v1/auth/admin/users',{name:`حصة ${name}`,email,password:PASS,role,schoolId,...extra},admin.csrf);let u=rr.json?.user;if(!u?.id){const f=await admin.call('GET',`/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`);u=f.json?.users?.[0];}step(`setup create ${name}`,!!u?.id,rr.status);return{...u,email};}
const director=await makeUser('director','school_admin');
const supervisor=await makeUser('supervisor','supervisor',{groupIds:[classId]});
const teacher=await makeUser('teacher','teacher');
const stu1=await makeUser('student1','student');
const stu2=await makeUser('student2','student');
await admin.call('PUT',`/api/v1/schools/${schoolId}/directors/${director.id}`,{status:'active',permissions:['SCHOOL_OVERVIEW_VIEW','SCHOOL_STUDENTS_VIEW','SCHOOL_STUDENTS_ADD','SCHOOL_STUDENTS_MOVE_CLASS','SCHOOL_CLASSES_MANAGE','SCHOOL_TEACHERS_ASSIGN','SCHOOL_ASSESSMENTS_MANAGE','SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_REPORTS_DETAILED_VIEW']},admin.csrf);
const dirS=await session(director.email);
for(const stu of [stu1,stu2]){const pr=await dirS.call('PUT',`/api/school-access/director/schools/${schoolId}/students/${stu.id}/class`,{classId},dirS.csrf);step(`setup place ${stu.email.split('@')[0]}`,pr.status<300,pr.status);}
const tax=await admin.call('GET','/api/v1/taxonomy/bootstrap?phase=full');
const path=(tax.json.paths||[]).find(p=>p.code==='qudrat')||tax.json.paths?.[0];
const subject=(tax.json.subjects||[]).find(s=>s.pathId===path.id)||tax.json.subjects?.[0];
const subjectSkills=(tax.json.skills||[]).filter(s=>s.subjectId===subject.id);
const skillA=subjectSkills[0], skillB=subjectSkills[1];
Object.assign(out.ids,{schoolId,classId,pathId:path.id,subjectId:subject.id,skillA:skillA?.id,skillB:skillB?.id,teacherId:teacher.id});
step('setup taxonomy two skills',!!skillA&&!!skillB,`${subject.name} A=${skillA?.name} B=${skillB?.name}`);
const at=await admin.call('PUT',`/api/v1/schools/${schoolId}/assignments`,{teacherId:teacher.id,classId,subjectId:subject.id,status:'active'},admin.csrf);
step('setup teacher assignment',at.status<300,at.status);
const supS=await session(supervisor.email);
async function makeQuestion(i,skill){
 const payload={questionCode:`SCQ-${stamp}-${i}`,ownerType:'school',ownerId:schoolId,version:{pathId:path.id,subjectId:subject.id,type:'mcq',text:`سؤال حصة ${stamp} ${i}: ما ناتج ${i}+${i}؟`,correctOptionIndex:1,explanation:`شرح حصة ${i}`,difficulty:'easy',options:[{text:String(i)},{text:String(i*2)},{text:String(i*3)}],skillLinks:[{skillId:skill.id,relationType:'main'}]}};
 const cr=await supS.call('POST','/api/v1/questions',payload,supS.csrf);
 const q=cr.json?.question||cr.json;
 if(q?.id){for(const [sess,to] of [[supS,'pending_review'],[dirS,'approved']]){const cur=await admin.call('GET',`/api/v1/questions/${q.id}`);const ver=cur.json?.question?.currentVersion||cur.json?.currentVersion||1;await sess.call('PATCH',`/api/v1/questions/${q.id}/workflow`,{expectedCurrentVersion:ver,status:to,reviewerNotes:'smart class slice'},sess.csrf);}}
 return q;
}
const qA=[]; for(let i=1;i<=5;i++) qA.push(await makeQuestion(i,skillA));
const qB=[]; for(let i=6;i<=7;i++) qB.push(await makeQuestion(i,skillB));
step('setup 5 skill-A + 2 skill-B approved',qA.every(q=>q?.id)&&qB.every(q=>q?.id),`${qA.length}+${qB.length}`);
const teaS=await session(teacher.email);
// 1) skill filter picker
const pickerA=await teaS.call('GET',`/api/v1/classroom/questions?schoolId=${schoolId}&classId=${classId}&subjectId=${subject.id}&skillId=${skillA.id}&limit=50`);
const itemsA=(pickerA.json?.items||[]).filter(i=>i.text?.includes(stamp));
step('picker skillId=A returns only skill-A slice questions',pickerA.status===200&&itemsA.length===5&&itemsA.every(i=>(i.skills||[]).some(s=>s.id===skillA.id)),`${pickerA.status} sliceItems=${itemsA.length} skills=${JSON.stringify(itemsA[0]?.skills)}`);
step('picker items carry skill names',itemsA.every(i=>(i.skills||[]).every(s=>s.name)),JSON.stringify(itemsA[0]?.skills));
const pickerB=await teaS.call('GET',`/api/v1/classroom/questions?schoolId=${schoolId}&classId=${classId}&subjectId=${subject.id}&skillId=${skillB.id}&limit=50`);
const itemsB=(pickerB.json?.items||[]).filter(i=>i.text?.includes(stamp));
step('picker skillId=B returns only skill-B slice questions',itemsB.length===2&&itemsB.every(i=>(i.skills||[]).some(s=>s.id===skillB.id)),`sliceItems=${itemsB.length}`);
const pickerBig=await teaS.call('GET',`/api/v1/classroom/questions?schoolId=${schoolId}&classId=${classId}&subjectId=${subject.id}&limit=500`);
step('picker limit bounded (500 rejected)',pickerBig.status===400,`${pickerBig.status} ${pickerBig.text}`);
// UI teacher picker skill select
let browser;
try{
 browser=await launch(); const {page}=await newPage(browser,'teacher-sc'); page.setDefaultTimeout(20000);
 await login(page,teacher.email);
 await page.goto(BASE+`/classroom/teacher?schoolId=${schoolId}`,{waitUntil:'domcontentloaded'}); await sleep(4000);
 let d=await dump(page); out.ui.teacherPicker={url:d.url,inputs:d.inputs.slice(0,10),body:d.bodyStart.slice(0,900)};
 const skillSelect=page.getByLabel('تصفية أسئلة الحصة حسب المهارة');
 step('UI teacher picker has skill filter',await skillSelect.count()===1,d.inputs.map(i=>i.label).join('|').slice(0,300));
 if(await skillSelect.count()){await skillSelect.selectOption(skillA.id); await sleep(2500); d=await dump(page);
  step('UI skill filter shows skill-A questions with skill chip',d.bodyStart.includes(`سؤال حصة ${stamp} 1`)&&d.bodyStart.includes(skillA.name)&&!d.bodyStart.includes(`سؤال حصة ${stamp} 6`),d.bodyStart.slice(0,600));}
 await shot(page,'smart-class-teacher-picker');
 await browser.close(); browser=null;
}catch(e){step('UI teacher picker journey',false,String(e).slice(0,400)); if(browser)await browser.close();}
// 2) batch session start publishes immediately
const create=await teaS.call('POST','/api/v1/classroom/sessions',{schoolId,classId,subjectId:subject.id,questionIds:qA.slice(0,3).map(q=>q.id),day:'sunday',period:1,publishedMode:'batch'},teaS.csrf);
const sess=create.json?.session, pin=create.json?.pin;
step('create batch session 3 skill-A',create.status<300&&sess?.id,create.status);
out.ids.sessionId=sess?.id;
const start=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/start`,{expectedRevision:sess.revision},teaS.csrf);
step('start batch session activates first batch',start.status<300&&!!start.json?.session?.activeBatchId&&start.json?.session?.activeQuestionOrdinal===0,`${start.status} activeBatch=${!!start.json?.session?.activeBatchId}`);
const s1=await session(stu1.email), s2=await session(stu2.email);
for(const [label,s] of [['student1',s1],['student2',s2]]){
 const j=await s.call('POST','/api/v1/classroom/join-by-pin',{pin,method:'pin'},s.csrf);
 const cur=await s.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
 const qs=cur.json?.state?.questions||[];
 step(`${label} joins and sees 3 instantly, no manual publish`,j.status<300&&qs.length===3&&qs.every(q=>q.active===true),`join=${j.status} count=${qs.length} ordinals=${qs.map(q=>q.ordinal).join(',')}`);
 step(`${label} no answer key before reveal`,qs.every(q=>q.correctOptionIndex==null&&!q.explanation),'key absent');
}
// 3) answers + teacher aggregate without names
await s1.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/0`,{selectedOptionIndex:1},s1.csrf);
await s2.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/0`,{selectedOptionIndex:0},s2.csrf);
const agg=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/aggregate`);
const aggQ=(agg.json?.aggregate?.questions||[]).find(q=>q.ordinal===0);
step('teacher live aggregate 2 answered 1 correct',aggQ?.responseCount===2&&aggQ?.correctCount===1,JSON.stringify(aggQ));
step('aggregate has no student names',!/حصة student/.test(JSON.stringify(agg.json||{})),'names absent');
// 4) append batch publishes immediately, previous stays
const batch=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/batches`,{label:'دفعة ثانية',questionIds:qA.slice(3,5).map(q=>q.id)},teaS.csrf);
step('append batch during session published in response',batch.status<300&&(batch.json?.batch?.questions||[]).every(q=>q.publishedAt),`${batch.status} published=${(batch.json?.batch?.questions||[]).map(q=>!!q.publishedAt).join(',')}`);
let cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
let qs=cur1.json?.state?.questions||[];
step('student sees 5 instantly after append, previous marked inactive',qs.length===5&&qs.slice(0,3).every(q=>q.active===false)&&qs.slice(3).every(q=>q.active===true),`ordinals=${qs.map(q=>q.ordinal).join(',')} active=${qs.map(q=>q.active).join(',')}`);
// reveal previous question: stays visible with key
const rev=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/reveal/0`,{},teaS.csrf);
cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
qs=cur1.json?.state?.questions||[];
const rq=qs.find(q=>q.ordinal===0);
step('revealed previous-batch question stays with key',rev.status<300&&qs.length===5&&rq?.revealed&&rq?.correctOptionIndex===1&&rq?.active===false,`count=${qs.length} revealed=${rq?.revealed}`);
// student UI badges
try{
 browser=await launch(); const {page}=await newPage(browser,'student-sc'); page.setDefaultTimeout(20000);
 await login(page,stu1.email);
 await page.goto(BASE+`/classroom/${sess.id}`,{waitUntil:'domcontentloaded'}); await sleep(4000);
 const d=await dump(page); out.ui.student={url:d.url,body:d.bodyStart.slice(0,1200)};
 step('UI student sees current + previous batch badges',d.bodyStart.includes('الدفعة الحالية')&&d.bodyStart.includes('دفعة سابقة'),d.bodyStart.slice(0,500));
 await shot(page,'smart-class-student');
 await browser.close(); browser=null;
}catch(e){step('UI student journey',false,String(e).slice(0,400)); if(browser)await browser.close();}
// 5) competition locked while running
const conf=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/competition/configure`,{durationSeconds:180},teaS.csrf);
step('configure competition on active batch',conf.status<300,conf.status);
await s1.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/3`,{selectedOptionIndex:1},s1.csrf);
await s2.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/3`,{selectedOptionIndex:0},s2.csrf);
const compLocked=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/competition`);
const comp=compLocked.json?.competition;
step('leaderboard locked while running (count only, no names)',comp?.resultsRevealed===false&&(comp?.leaderboard||[]).length===0&&comp?.participantCount===2&&!/حصة student/.test(JSON.stringify(compLocked.json||{})),JSON.stringify({revealed:comp?.resultsRevealed,count:comp?.participantCount,board:(comp?.leaderboard||[]).length}));
const compStudent=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/competition`);
step('student cannot read competition standings',compStudent.status===403,compStudent.status);
const pres=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/presentation`);
step('presentation (projector) has no names',!/حصة student/.test(JSON.stringify(pres.json||{})),pres.status);
// projector UI podium locked
try{
 browser=await launch(); const {page}=await newPage(browser,'projector-sc'); page.setDefaultTimeout(20000);
 await login(page,teacher.email);
 await page.goto(BASE+`/classroom/${sess.id}/projector`,{waitUntil:'domcontentloaded'}); await sleep(4000);
 const podiumBtn=page.getByRole('button',{name:/الصدارة/}).first();
 if(await podiumBtn.count()){await podiumBtn.click(); await sleep(1500);}
 const d=await dump(page); out.ui.projector={url:d.url,body:d.bodyStart.slice(0,900)};
 step('UI projector podium locked without names',d.bodyStart.includes('الصدارة مقفلة أثناء الحل')&&!/حصة student/.test(d.bodyStart),d.bodyStart.slice(0,500));
 await shot(page,'smart-class-projector-locked');
 await browser.close(); browser=null;
}catch(e){step('UI projector journey',false,String(e).slice(0,400)); if(browser)await browser.close();}
// teacher ends competition -> reveal
const endComp=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/competition/end`,{},teaS.csrf);
const compAfter=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/competition`);
const comp2=compAfter.json?.competition;
step('leaderboard revealed after teacher ends competition',endComp.status<300&&comp2?.resultsRevealed===true&&(comp2?.leaderboard||[]).length===2&&(comp2.leaderboard[0].studentName||'').includes('student1'),JSON.stringify({revealed:comp2?.resultsRevealed,board:(comp2?.leaderboard||[]).map(x=>({name:x.studentName,correct:x.correct,score:x.score}))}));
const end=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/end`,{},teaS.csrf);
step('end session report',end.status<300&&!!end.json?.report,`${end.status} totals=${JSON.stringify(end.json?.report?.totals)}`);
out.finishedAt=new Date().toISOString(); out.events=events.filter(e=>e.type==='pageerror').slice(0,10);
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/smart-class-slice.json',JSON.stringify(out,null,2));
console.log('SUMMARY',out.steps.filter(s=>s.ok).length,'/',out.steps.length);
