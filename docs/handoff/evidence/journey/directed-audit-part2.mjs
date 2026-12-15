import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const supUi=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const out={steps:[],ids:{...part1.ids,supUiAssessment:supUi.assessment.id,supUiAssignment:supUi.assignments.items[0].id},emails:part1.emails};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,800)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,260)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,900)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{email,call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,user:lr.json?.user};}
const S={};for(const [k,email] of Object.entries({admin:'<redacted-email>',...part1.emails}))S[k]=await session(email);
const ids=part1.ids;
function writePayload(title,ownerType,ownerSchoolId,ownerUserId=''){
 return {code:`DIR-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random()*999)}`,ownerType,ownerSchoolId,ownerUserId,assignedTeacherId:'',isVisible:true,
 version:{version:1,accessType:'private',title,description:'',pathId:ids.path,subjectId:ids.subject,kind:'normal',normalMode:'exam',showExplanations:true,showAnswers:true,showResultsReport:true,returnToSourceOnFinish:true,maxAttempts:2,passingScore:50,timeLimitSeconds:600,randomizeQuestions:false,randomizeOptions:false,showProgressBar:true,requireAnswerBeforeNext:false,allowQuestionReview:true,optionLayout:'auto',presentation:{},revisionNote:'directed audit'},
 sections:[],questions:ids.questions.map((qid,i)=>({questionId:qid,questionVersion:1,sectionId:'',sortOrder:i,points:1}))};
}
async function createAs(sess,title,ownerType,schoolId){
 const r=await sess.call('POST','/api/v1/assessments',writePayload(title,ownerType,schoolId),sess.csrf);
 step(`create draft ${title}`,r.status<300,`${r.status} ${r.text}`);
 return r.json?.assessment;
}
async function workflow(sess,a,to,notes=''){
 const cur=await S.admin.call('GET',`/api/v1/assessments/${a.id}`);
 const rev=cur.json.assessment.revision;
 const r=await sess.call('POST',`/api/v1/assessments/${a.id}/workflow`,{expectedRevision:rev,status:to,reviewerNotes:notes},sess.csrf);
 step(`workflow ${a.code||a.id.slice(0,8)} -> ${to} by ${sess.email.split('@')[0]}`,true,`status=${r.status} ${r.text}`);
 return r;
}
async function publish(sess,a,published=true){
 const cur=await S.admin.call('GET',`/api/v1/assessments/${a.id}`);const rev=cur.json.assessment.revision;
 const r=await sess.call('POST',`/api/v1/assessments/${a.id}/publication`,{expectedRevision:rev,published},sess.csrf);
 step(`publication ${published} ${a.code||''} by ${sess.email.split('@')[0]}`,true,`status=${r.status} ${r.text}`);return r;
}
async function assign(sess,a,body,label){
 const r=await sess.call('POST',`/api/v1/assessments/${a.id}/assignments`,{schoolId:ids.school1,userIds:[],classIds:[],supervisorMessage:'',opensAt:new Date(Date.now()-60000).toISOString(),closesAt:null,maxAttemptsOverride:2,...body},sess.csrf);
 step(`assign ${label}`,true,`status=${r.status} ${r.text}`);return r;
}
async function mine(sess){const r=await sess.call('GET','/api/v1/assessment-assignments/mine?page=1&limit=50');return r.json?.items||[];}
async function mineTitles(label){const items=await mine(S[label]);step(`mine ${label}`,true,items.map(x=>x.title).join(' | ')||'empty');return items;}
// Lifecycle A: supervisor draft -> reject by director -> resubmit -> approve director -> publish supervisor
const aLife=await createAs(S.supervisor,`دورة حياة موجه ${part1.stamp}`,'school',ids.school1);
if(aLife){
 out.ids.aLife=aLife.id;
 await workflow(S.teacher,aLife,'pending_review','teacher submit attempt');
 await workflow(S.supervisor,aLife,'pending_review','submit');
 await workflow(S.supervisor,aLife,'approved','self approve attempt');
 await workflow(S.director,aLife,'rejected','يحتاج تعديل العنوان');
 await workflow(S.supervisor,aLife,'pending_review','resubmit');
 await workflow(S.director,aLife,'approved','approved');
 await publish(S.teacher,aLife,true);
 await publish(S.supervisor,aLife,true);
 // assign one student only
 const as1=await assign(S.supervisor,aLife,{userIds:[ids.stuTarget]},'one student supervisor');
 out.ids.assignStudent=as1.json?.assignment?.id;
 // duplicate assignment same scope
 await assign(S.supervisor,aLife,{userIds:[ids.stuTarget]},'duplicate one student');
 // teacher assign attempt to class B (outside assignment), director assign multiple classes, whole school via all classes? and empty audience
 await assign(S.teacher,aLife,{classIds:[ids.classB]},'teacher class B');
 const asMulti=await assign(S.director,aLife,{classIds:[ids.classA,ids.classB]},'director multiple classes');
 out.ids.assignMulti=asMulti.json?.assignment?.id;
 await assign(S.director,aLife,{userIds:[],classIds:[]},'director empty audience whole-school attempt');
 await assign(S.supervisorWhole,aLife,{classIds:[ids.classB]},'whole-school supervisor class B');
 await assign(S.supervisor,aLife,{classIds:[ids.classB]},'class-scoped supervisor class B outside scope');
 await assign(S.director2,aLife,{schoolId:ids.school2,classIds:[ids.classC]},'director2 other school on school1 assessment');
}
for(const label of ['stuTarget','stuSame','stuB','stuOther','independent']) await mineTitles(label);
// Student attempt on supervisor UI assignment (class A)
const mineTarget=await mine(S.stuTarget);
const uiAssign=mineTarget.find(x=>x.assessmentId===supUi.assessment.id)||mineTarget[0];
step('target sees UI assignment',!!uiAssign,JSON.stringify(uiAssign).slice(0,400));
let attemptId=null;
if(uiAssign){
 const start=await S.stuTarget.call('POST',`/api/v1/assessment-assignments/${(uiAssign.assignmentId||uiAssign.id)}/start`,{startKey:`dir-${part1.stamp}-1`},S.stuTarget.csrf);
 step('target start assignment',start.status<300,`${start.status} ${start.text}`);
 const att=start.json?.attempt;attemptId=att?.id;out.ids.attempt=attemptId;
 step('attempt payload answer leak check',true,`keys=${Object.keys(att||{}).join(',')} textHasCorrect=${JSON.stringify(att||{}).includes('correctOption')} textHasExplanation=${JSON.stringify(att||{}).includes('الشرح السري')}`);
 const qs=att?.questions||[];
 for(const [i,q] of qs.entries()){
  const qid=q.questionId||q.id;
  const save=await S.stuTarget.call('PUT',`/api/v1/assessment-attempts/${attemptId}/answers/${qid}`,{selectedOptionIndex:1,textAnswer:'',timeSpentSeconds:5,markedForReview:false},S.stuTarget.csrf);
  step(`target save answer ${i+1}`,save.status<300,`${save.status} ${save.text}`);
 }
 // resume same startKey and new startKey
 const resume=await S.stuTarget.call('POST',`/api/v1/assessment-assignments/${(uiAssign.assignmentId||uiAssign.id)}/start`,{startKey:`dir-${part1.stamp}-1`},S.stuTarget.csrf);
 step('target resume same startKey same attempt',resume.json?.attempt?.id===attemptId,`${resume.status} id=${resume.json?.attempt?.id}`);
 const resume2=await S.stuTarget.call('POST',`/api/v1/assessment-assignments/${(uiAssign.assignmentId||uiAssign.id)}/start`,{startKey:`dir-${part1.stamp}-2`},S.stuTarget.csrf);
 step('target start new key while in progress',true,`${resume2.status} id=${resume2.json?.attempt?.id} same=${resume2.json?.attempt?.id===attemptId} ${resume2.text}`);
 // non-target direct starts
 for(const label of ['stuB','stuOther','independent']){
  const r=await S[label].call('POST',`/api/v1/assessment-assignments/${(uiAssign.assignmentId||uiAssign.id)}/start`,{startKey:`dir-${label}-${part1.stamp}`},S[label].csrf);
  step(`non-target ${label} direct assignment start denied`,r.status>=400,`${r.status} ${r.text}`);
  const direct=await S[label].call('POST',`/api/v1/assessments/${supUi.assessment.id}/attempts`,{startKey:`dir-direct-${label}`},S[label].csrf);
  step(`non-target ${label} direct assessment start denied`,direct.status>=400,`${direct.status} ${direct.text}`);
 }
 const submit=await S.stuTarget.call('POST',`/api/v1/assessment-attempts/${attemptId}/submit`,{submissionKey:`sub-${part1.stamp}`},S.stuTarget.csrf);
 step('target submit',submit.status<300,`${submit.status} ${submit.text}`);
 const submit2=await S.stuTarget.call('POST',`/api/v1/assessment-attempts/${attemptId}/submit`,{submissionKey:`sub-${part1.stamp}`},S.stuTarget.csrf);
 step('target duplicate submit same key',true,`${submit2.status} ${submit2.text}`);
 const result=await S.stuTarget.call('GET',`/api/v1/assessment-attempts/${attemptId}/result`);
 step('target result',result.status===200,`${result.status} ${result.text}`);
 out.result=result.json;
 // second attempt up to limit 2, then third
 for(let n=2;n<=3;n++){
  const st=await S.stuTarget.call('POST',`/api/v1/assessment-assignments/${(uiAssign.assignmentId||uiAssign.id)}/start`,{startKey:`dir-${part1.stamp}-attempt${n}`},S.stuTarget.csrf);
  step(`target attempt ${n} start`,true,`${st.status} ${st.text}`);
  if(st.json?.attempt?.id){
   const att2=st.json.attempt;
   for(const q of att2.questions||[]){await S.stuTarget.call('PUT',`/api/v1/assessment-attempts/${att2.id}/answers/${q.questionId||q.id}`,{selectedOptionIndex:0,textAnswer:'',timeSpentSeconds:3,markedForReview:false},S.stuTarget.csrf);}
   const sb=await S.stuTarget.call('POST',`/api/v1/assessment-attempts/${att2.id}/submit`,{submissionKey:`sub${n}-${part1.stamp}`},S.stuTarget.csrf);
   step(`target attempt ${n} submit`,sb.status<300,`${sb.status} ${sb.text}`);
  }
 }
}
// Results reflection endpoints
if(attemptId){
 for(const label of ['teacher','supervisor','director','parent','stuSame','admin']){
  const r=await S[label].call('GET',`/api/v1/assessment-attempts/${attemptId}/result`);
  const review=await S[label].call('GET',`/api/v1/assessment-attempts/${attemptId}/review`);
  step(`result reflection ${label}`,true,`result=${r.status} review=${review.status} ${r.text.slice(0,220)}`);
 }
 const dirReport=await S.director.call('GET',`/api/school-access/director/schools/${ids.school1}/academic/assessments/${supUi.assessment.id}/report`);
 step('director assessment report',true,`${dirReport.status} ${dirReport.text}`);
 const dirLearners=await S.director.call('GET',`/api/school-access/director/schools/${ids.school1}/academic/assessments/${supUi.assessment.id}/learners?page=1&limit=50`);
 step('director assessment learners',true,`${dirLearners.status} ${dirLearners.text}`);
 const parentResults=await S.parent.call('GET','/api/v1/parents/children/results');
 step('parent children results probe',true,`${parentResults.status} ${parentResults.text}`);
}
// Close assignment, unpublish, republish, archive lifecycle assessment
if(out.ids.assignStudent){
 const close=await S.supervisor.call('POST',`/api/v1/assessment-assignments/${out.ids.assignStudent}/status`,{status:'closed'},S.supervisor.csrf);
 step('close student assignment',true,`${close.status} ${close.text}`);
 const reopen=await S.supervisor.call('POST',`/api/v1/assessment-assignments/${out.ids.assignStudent}/status`,{status:'active'},S.supervisor.csrf);
 step('reopen student assignment',true,`${reopen.status} ${reopen.text}`);
 const cancel=await S.teacher.call('POST',`/api/v1/assessment-assignments/${out.ids.assignStudent}/status`,{status:'cancelled'},S.teacher.csrf);
 step('teacher cancel assignment attempt',true,`${cancel.status} ${cancel.text}`);
}
if(aLife){
 await publish(S.supervisor,aLife,false);
 for(const label of ['stuTarget','stuSame','stuB']) await mineTitles(label+' after unpublish life');
 await publish(S.director,aLife,true);
 await workflow(S.director,aLife,'archived','archive attempt published');
 const cur=await S.admin.call('GET',`/api/v1/assessments/${aLife.id}`);
 step('life assessment final state',true,JSON.stringify(cur.json.assessment).slice(0,500));
}
// Teacher-owned draft lifecycle
const aTeacher=await createAs(S.teacher,`اختبار معلم موجه ${part1.stamp}`,'teacher','');
if(aTeacher){
 out.ids.aTeacher=aTeacher.id;
 await workflow(S.teacher,aTeacher,'pending_review','teacher submit');
 await workflow(S.supervisor,aTeacher,'approved','supervisor approve teacher');
 await workflow(S.director,aTeacher,'approved','director approve teacher');
 await workflow(S.admin,aTeacher,'approved','admin approve teacher');
 await publish(S.teacher,aTeacher,true);
 await publish(S.admin,aTeacher,true);
 await assign(S.teacher,aTeacher,{classIds:[ids.classA]},'teacher own class A');
 await assign(S.supervisor,aTeacher,{classIds:[ids.classA]},'supervisor assign teacher assessment');
}
for(const label of ['stuTarget','stuSame','stuB']) await mineTitles(label+' final');
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-audit-part2.json',JSON.stringify(out,null,2));
console.log('DONE steps',out.steps.length,'fails',out.steps.filter(s=>!s.ok).length);
