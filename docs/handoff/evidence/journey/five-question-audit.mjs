import fs from 'node:fs';
import {launch,newPage,login,dump,BASE,sleep,events,shot} from './lib.mjs';
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const stamp=Date.now().toString(36);
const out={stamp,startedAt:new Date().toISOString(),steps:[],ids:{},ui:{}};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,800)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,260)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,800)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{email,call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,loginStatus:lr.status,user:lr.json?.user};}
const admin=await session('<redacted-email>');
step('setup admin login',admin.loginStatus===200,admin.loginStatus);
// setup school/class/users (API setup, not UI success)
let r=await admin.call('POST','/api/v1/schools',{name:`مدرسة خمسة أسئلة ${stamp}`,code:`FIVE-${stamp}`},admin.csrf);
const schoolId=r.json?.school?.id;
await admin.call('PUT',`/api/v1/schools/${schoolId}/contract`,{status:'active',modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','SMART_CLASSROOM']},admin.csrf);
r=await admin.call('POST',`/api/v1/schools/${schoolId}/classes`,{name:'فصل الخمسة'},admin.csrf);
const classId=r.json?.class?.id;
async function makeUser(name,role,extra={}){const email=`five-${name}-${stamp}@example.test`;const rr=await admin.call('POST','/api/v1/auth/admin/users',{name:`خمسة ${name}`,email,password:PASS,role,schoolId,...extra},admin.csrf);let u=rr.json?.user;if(!u?.id){const f=await admin.call('GET',`/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`);u=f.json?.users?.[0];}step(`setup create ${name}`,!!u?.id,rr.status);return{...u,email};}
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
const skill=(tax.json.skills||[]).find(s=>s.subjectId===subject.id);
Object.assign(out.ids,{schoolId,classId,pathId:path.id,subjectId:subject.id,skillId:skill?.id,teacherId:teacher.id,stu1:stu1.id,stu2:stu2.id});
step('setup taxonomy',!!subject,`${path.name}/${subject.name}/skill=${skill?.name||'none'}`);
const at=await admin.call('PUT',`/api/v1/schools/${schoolId}/assignments`,{teacherId:teacher.id,classId,subjectId:subject.id,status:'active'},admin.csrf);
step('setup teacher assignment',at.status<300,`${at.status} ${at.text}`);
// 7 school questions approved (setup API)
const supS=await session(supervisor.email);
const questions=[];
for(let i=1;i<=7;i++){
 const payload={questionCode:`FIVEQ-${stamp}-${i}`,ownerType:'school',ownerId:schoolId,version:{pathId:path.id,subjectId:subject.id,type:'mcq',text:`سؤال خمسة ${i}: ما ناتج ${i}+${i}؟`,correctOptionIndex:1,explanation:`شرح خمسة ${i}`,difficulty:'easy',options:[{text:String(i)},{text:String(i*2)},{text:String(i*3)}],skillLinks:skill?[{skillId:skill.id,relationType:'main'}]:[]}};
 const cr=await supS.call('POST','/api/v1/questions',payload,supS.csrf);
 const q=cr.json?.question||cr.json;
 if(q?.id){questions.push(q);
  for(const [sess,to] of [[supS,'pending_review'],[dirS,'approved']]){
   const cur=await admin.call('GET',`/api/v1/questions/${q.id}`);
   const ver=cur.json?.question?.currentVersion||cur.json?.currentVersion||1;
   await sess.call('PATCH',`/api/v1/questions/${q.id}/workflow`,{expectedCurrentVersion:ver,status:to,reviewerNotes:'five audit'},sess.csrf);
  }}
}
step('setup 7 approved school questions',questions.length===7,questions.length);
const qids=questions.map(q=>q.id); out.ids.questionIds=qids;
const teaS=await session(teacher.email);
// picker: skill filter presence in payload?
const picker=await teaS.call('GET',`/api/v1/classroom/questions?schoolId=${schoolId}&classId=${classId}&subjectId=${subject.id}&limit=40`);
const items=picker.json?.items||[];
step('teacher question picker lists approved',picker.status===200&&items.length>=7,`${picker.status} count=${items.length} keys=${items[0]?Object.keys(items[0]).join(','):''}`);
step('picker exposes skill for filtering',items.some(i=>i.skillId||i.skillIds||i.skillName),JSON.stringify(items[0]||{}).slice(0,300));
// template of 5
const tpl=await teaS.call('POST','/api/v1/questions/classroom-templates',{schoolId,title:`حزمة خمسة ${stamp}`,questionIds:qids.slice(0,5),challengeIds:[]},teaS.csrf);
const template=tpl.json?.template;
step('create prepared package of 5 (API)',tpl.status<300&&template?.id,`${tpl.status} ${tpl.text}`);
const tplList=await teaS.call('GET',`/api/v1/questions/classroom-templates?schoolId=${schoolId}`);
step('list prepared packages contains 5', (tplList.json?.templates||[]).some(t=>t.id===template?.id&&(t.questionIds||[]).length===5),`${tplList.status} count=${(tplList.json?.templates||[]).length}`);
// UI: teacher prepared tab sees package + launch affordance
try{
 const browser=await launch(); const {page}=await newPage(browser,'teacher-five'); page.setDefaultTimeout(20000);
 await login(page,teacher.email);
 await page.goto(BASE+'/school-teacher-dashboard?tab=prepared-questions',{waitUntil:'domcontentloaded'}); await sleep(3500);
 let d=await dump(page); out.ui.prepared={url:d.url,buttons:d.buttons.slice(0,40),body:d.bodyStart.slice(0,1500)};
 step('UI prepared tab shows saved package',d.bodyStart.includes(`حزمة خمسة ${stamp}`),d.bodyStart.slice(0,400));
 step('UI prepared tab has launch/use package action',d.buttons.some(b=>/إطلاق|استخدام|تشغيل|بدء/.test(b)),d.buttons.join(' | ').slice(0,400));
 await shot(page,'five-prepared');
 // try click launch-like button near package
 const btn=page.getByRole('button',{name:/إطلاق|استخدام الحزمة|تشغيل/}).first();
 if(await btn.count()){await btn.click();await sleep(2500);d=await dump(page);out.ui.launchDialog={url:d.url,buttons:d.buttons.slice(0,40),body:d.bodyStart.slice(0,1500)};
  step('UI launch dialog shows package 5 in order',/5|خمسة/.test(d.bodyStart)&&d.bodyStart.includes('حزمة'),d.bodyStart.slice(0,500));}
 else step('UI launch dialog shows package 5 in order',false,'no launch button found');
 await browser.close();
}catch(e){step('UI teacher prepared journey',false,String(e).slice(0,400));}
// API session from template ids, batch mode
const create=await teaS.call('POST','/api/v1/classroom/sessions',{schoolId,classId,subjectId:subject.id,questionIds:template?.questionIds||qids.slice(0,5),day:'sunday',period:1,publishedMode:'batch'},teaS.csrf);
const sess=create.json?.session, pin=create.json?.pin;
step('create session from package 5 batch mode',create.status<300&&sess?.id,`${create.status} ${create.text}`);
out.ids.sessionId=sess?.id;
const start=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/start`,{expectedRevision:sess.revision},teaS.csrf);
step('start session',start.status<300,`${start.status} ${start.text}`);
// students join by PIN, check current instantly
const s1=await session(stu1.email), s2=await session(stu2.email);
for(const [label,s] of [['student1',s1],['student2',s2]]){
 const j=await s.call('POST','/api/v1/classroom/join-by-pin',{pin,method:'pin'},s.csrf);
 step(`${label} joins by PIN`,j.status<300,`${j.status} ${j.text}`);
 const cur=await s.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
 const qs=cur.json?.state?.questions||[];
 step(`${label} sees questions instantly`,qs.length>=1,`count=${qs.length} ordinals=${qs.map(q=>q.ordinal).join(',')}`);
 step(`${label} no answer key before reveal`,qs.every(q=>q.correctOptionIndex==null&&!q.explanation),JSON.stringify(qs[0]||{}).slice(0,300));
}
// publish first if needed
let cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
let ords=(cur1.json?.state?.questions||[]).map(q=>q.ordinal);
if(!ords.length){const pub=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/publish/1`,{},teaS.csrf);step('teacher publishes question 1',pub.status<300,`${pub.status} ${pub.text}`);cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);ords=(cur1.json?.state?.questions||[]).map(q=>q.ordinal);step('student sees after publish',ords.length>=1,ords.join(','));}
// answer: stu1 correct(1), stu2 wrong(0) on first ordinal; both answer rest correct if visible
const firstOrd=ords[0]||1;
let a=await s1.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/${firstOrd}`,{selectedOptionIndex:1},s1.csrf);
step('student1 answers',a.status<300,`${a.status} ${a.text}`); step('answer response hides correctness',!('correct' in (a.json?.response||{}))&&!('isCorrect' in (a.json?.response||{})),a.text);
a=await s2.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/${firstOrd}`,{selectedOptionIndex:0},s2.csrf);
step('student2 answers',a.status<300,`${a.status} ${a.text}`);
for(const o of ords.slice(1)){await s1.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/${o}`,{selectedOptionIndex:1},s1.csrf);await s2.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/${o}`,{selectedOptionIndex:1},s2.csrf);}
// aggregate + presentation privacy
const agg=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/aggregate`);
const aggQ=(agg.json?.aggregate?.questions||[]).find(q=>q.ordinal===firstOrd);
step('teacher live aggregate counts',agg.status===200&&aggQ?.responseCount===2&&aggQ?.correctCount===1,JSON.stringify(agg.json?.aggregate||{}).slice(0,400));
step('aggregate has no student names',!/خمسة student/.test(JSON.stringify(agg.json||{})),'names absent check');
const pres=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/presentation`);
step('presentation no names/key before reveal',!/خمسة student/.test(JSON.stringify(pres.json||{}))&&(pres.json?.presentation?.questions||[]).every(q=>q.correctOptionIndex==null),`${pres.status}`);
// append batch during session (2 more)
const batch=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/batches`,{label:'دفعة أثناء الحصة',questionIds:qids.slice(5,7)},teaS.csrf);
step('append batch during session',batch.status<300,`${batch.status} ${batch.text}`);
cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
let ords2=(cur1.json?.state?.questions||[]).map(q=>q.ordinal);
step('student sees appended batch instantly',ords2.length>ords.length,`before=${ords.join(',')} after=${ords2.join(',')}`);
if(ords2.length===ords.length){
 // maybe need publish next ordinal
 const pub=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/publish/${Math.max(...ords)+1}`,{},teaS.csrf);
 step('publish appended question',pub.status<300,`${pub.status} ${pub.text}`);
 cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);ords2=(cur1.json?.state?.questions||[]).map(q=>q.ordinal);
 step('student sees appended after publish',ords2.length>ords.length,ords2.join(','));
}
for(const o of ords2.filter(o=>!ords.includes(o))){await s1.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/${o}`,{selectedOptionIndex:1},s1.csrf);await s2.call('PUT',`/api/v1/classroom/sessions/${sess.id}/answers/${o}`,{selectedOptionIndex:1},s2.csrf);}
// reveal first, student sees key
const rev=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/reveal/${firstOrd}`,{},teaS.csrf);
step('teacher reveals result',rev.status<300,`${rev.status} ${rev.text}`);
cur1=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
const rq=(cur1.json?.state?.questions||[]).find(q=>q.ordinal===firstOrd);
step('student sees key/explanation after reveal',rq?.correctOptionIndex===1&&!!rq?.explanation,JSON.stringify(rq||{}).slice(0,300));
// end + report
const end=await teaS.call('POST',`/api/v1/classroom/sessions/${sess.id}/end`,{},teaS.csrf);
step('end session returns report',end.status<300&&!!end.json?.report,`${end.status} ${end.text}`);
const rep=await teaS.call('GET',`/api/v1/classroom/sessions/${sess.id}/report`);
const report=rep.json?.report;
step('report totals responses',report?.totals?.responses>=4,JSON.stringify(report?.totals||{}));
step('report questions carry skillIds', (report?.questions||[]).some(q=>(q.skillIds||[]).includes(skill?.id)),JSON.stringify((report?.questions||[]).map(q=>q.skillIds)));
step('report attendance both students',(report?.attendance||[]).length>=2,JSON.stringify(report?.roster||{}));
out.reportSummary={totals:report?.totals,roster:report?.roster,questions:(report?.questions||[]).map(q=>({ordinal:q.ordinal,answered:q.answered,correct:q.correct,skillIds:q.skillIds})),batches:(report?.batches||[]).map(b=>({label:b.label,ordinals:b.questionOrdinals,totals:b.totals}))};
// student/parent reflection after end
const stuAfter=await s1.call('GET',`/api/v1/classroom/sessions/${sess.id}/current`);
step('student can read own session after end',stuAfter.status===200,`${stuAfter.status} ${stuAfter.text}`);
out.finishedAt=new Date().toISOString(); out.events=events.slice(0,30);
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/five-question-audit.json',JSON.stringify(out,null,2));
console.log('SUMMARY',out.steps.filter(s=>s.ok).length,'/',out.steps.length);
