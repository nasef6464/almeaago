import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const supUi=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const out={steps:[],ids:{...part1.ids}};
const step=(n,ok,d='')=>{out.steps.push({name:n,ok:!!ok,detail:String(d).slice(0,900)});console.log(`${ok?'PASS':'FAIL'} ${n} ${String(d).slice(0,300)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,1000)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{email,call,csrf:cr.json?.csrfToken||lr.json?.csrfToken};}
const S={};for(const [k,email] of Object.entries({admin:'<redacted-email>',...part1.emails}))S[k]=await session(email);
const ids=part1.ids;
const attemptId='01a27101-72ee-78b1-8031-3624e72166d9';
// parent reflection correct endpoint + other child
for(const [label,child] of [['linked target',ids.stuTarget],['same class unlinked',ids.stuSame],['other school',ids.stuOther]]){
 const r=await S.parent.call('GET',`/api/v1/parents/children/${child}/results?page=1&limit=20`);
 step(`parent results ${label}`,true,`${r.status} ${r.text}`);
}
// director report/learners/result, supervisor/teacher equivalents
const base=`/api/school-access/director/schools/${ids.school1}/academic/assessments/${supUi.assessment.id}`;
for(const [label,sess,path] of [['director report',S.director,base+'/report'],['director learners',S.director,base+'/learners?page=1&limit=50'],['director learner result',S.director,base+`/results/${attemptId}`],['supervisor director-report',S.supervisor,base+'/report'],['teacher director-report',S.teacher,base+'/report'],['director2 report school1',S.director2,base+'/report']]){
 const r=await sess.call('GET',path);step(label,true,`${r.status} ${r.text}`);
}
// supervisor/teacher assignment list + results placeholders API?
for(const label of ['supervisor','supervisorWhole','teacher','director']){
 const r=await S[label].call('GET',`/api/v1/assessments/${supUi.assessment.id}/assignments?page=1&limit=50`);
 step(`assignments list ${label}`,true,`${r.status} count=${r.json?.items?.length} ${r.text.slice(0,200)}`);
}
// Reject/resubmit fresh draft (director rejects before supervisor self-approves)
function payload(title,ownerType='school'){return{code:`DIR-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random()*999)}`,ownerType,ownerSchoolId:ownerType==='school'?ids.school1:'',ownerUserId:'',assignedTeacherId:'',isVisible:true,version:{version:1,accessType:'private',title,description:'',pathId:ids.path,subjectId:ids.subject,kind:'normal',normalMode:'exam',showExplanations:true,showAnswers:true,showResultsReport:true,returnToSourceOnFinish:true,maxAttempts:1,passingScore:50,timeLimitSeconds:600,randomizeQuestions:false,randomizeOptions:false,showProgressBar:true,requireAnswerBeforeNext:false,allowQuestionReview:true,optionLayout:'auto',presentation:{},revisionNote:'audit'},sections:[],questions:ids.questions.map((qid,i)=>({questionId:qid,questionVersion:1,sectionId:'',sortOrder:i,points:1}))};}
async function wf(sess,a,to,notes){const cur=await S.admin.call('GET',`/api/v1/assessments/${a.id}`);const r=await sess.call('POST',`/api/v1/assessments/${a.id}/workflow`,{expectedRevision:cur.json.assessment.revision,status:to,reviewerNotes:notes},sess.csrf);step(`wf ${to} by ${sess.email.split('@')[0]}`,true,`${r.status} ${r.text}`);return r;}
let r=await S.supervisor.call('POST','/api/v1/assessments',payload(`رفض وإعادة ${part1.stamp}`),S.supervisor.csrf);
const aReject=r.json.assessment;out.ids.aReject=aReject.id;step('create reject-flow draft',r.status<300,`${r.status} ${aReject.code}`);
await wf(S.supervisor,aReject,'pending_review','submit');
await wf(S.director,aReject,'rejected','ملاحظة رفض: عدّل العنوان');
let cur=await S.admin.call('GET',`/api/v1/assessments/${aReject.id}`);
step('rejected state notes persisted',cur.json.assessment.workflowStatus==='rejected',JSON.stringify(cur.json.assessment).slice(0,500));
// edit title after rejection (new version?)
const editPayload=payload(`رفض وإعادة معدّل ${part1.stamp}`);editPayload.code=aReject.code;
const edit=await S.supervisor.call('PATCH',`/api/v1/assessments/${aReject.id}`,{expectedRevision:cur.json.assessment.revision,...editPayload},S.supervisor.csrf);
step('edit rejected assessment',true,`${edit.status} ${edit.text}`);
await wf(S.supervisor,aReject,'pending_review','resubmit after edit');
await wf(S.director,aReject,'approved','approved after edit');
// publish, future open + past close assignments
cur=await S.admin.call('GET',`/api/v1/assessments/${aReject.id}`);
const pub=await S.director.call('POST',`/api/v1/assessments/${aReject.id}/publication`,{expectedRevision:cur.json.assessment.revision,published:true},S.director.csrf);
step('director publish reject-flow',true,`${pub.status} ${pub.text}`);
const future=new Date(Date.now()+3600e3).toISOString(),past=new Date(Date.now()-3600e3).toISOString(),past2=new Date(Date.now()-7200e3).toISOString();
for(const [label,body] of [['future open',{userIds:[ids.stuSame],opensAt:future,closesAt:null}],['past close',{userIds:[ids.stuB],opensAt:past2,closesAt:past}],['invalid window',{userIds:[ids.stuTarget],opensAt:future,closesAt:past}]]){
 const ar=await S.supervisor.call('POST',`/api/v1/assessments/${aReject.id}/assignments`,{schoolId:ids.school1,classIds:[],supervisorMessage:'',maxAttemptsOverride:1,...body},S.supervisor.csrf);
 step(`assign ${label}`,true,`${ar.status} ${ar.text}`);
}
for(const label of ['stuSame','stuB','stuTarget']){
 const m=await S[label].call('GET','/api/v1/assessment-assignments/mine?page=1&limit=50');
 step(`mine after time windows ${label}`,true,(m.json.items||[]).filter(x=>x.assessmentId===aReject.id).length+' reject-flow assignments visible');
}
// archive approved published, then assign/start attempts
await wf(S.director,aReject,'archived','archive');
cur=await S.admin.call('GET',`/api/v1/assessments/${aReject.id}`);
step('archived state',true,JSON.stringify(cur.json.assessment).slice(0,400));
const ar=await S.supervisor.call('POST',`/api/v1/assessments/${aReject.id}/assignments`,{schoolId:ids.school1,userIds:[ids.stuTarget],classIds:[],supervisorMessage:'',opensAt:past,closesAt:null,maxAttemptsOverride:1},S.supervisor.csrf);
step('assign archived assessment',true,`${ar.status} ${ar.text}`);
// teacher-owned lifecycle
r=await S.teacher.call('POST','/api/v1/assessments',payload(`اختبار معلم ${part1.stamp}`,'teacher'),S.teacher.csrf);
step('teacher create draft',true,`${r.status} ${r.text}`);
const aTeacher=r.json?.assessment;
if(aTeacher){out.ids.aTeacher=aTeacher.id;
 await wf(S.teacher,aTeacher,'pending_review','teacher submit');
 await wf(S.supervisor,aTeacher,'approved','supervisor approve teacher');
 await wf(S.director,aTeacher,'approved','director approve teacher');
 await wf(S.admin,aTeacher,'approved','admin approve teacher');
 cur=await S.admin.call('GET',`/api/v1/assessments/${aTeacher.id}`);
 const p1=await S.teacher.call('POST',`/api/v1/assessments/${aTeacher.id}/publication`,{expectedRevision:cur.json.assessment.revision,published:true},S.teacher.csrf);
 step('teacher publish own',true,`${p1.status} ${p1.text}`);
 for(const [label,sess,body] of [['teacher assign class A',S.teacher,{classIds:[ids.classA]}],['teacher assign class B outside',S.teacher,{classIds:[ids.classB]}],['supervisor assign teacher exam class A',S.supervisor,{classIds:[ids.classA]}]]){
  const x=await sess.call('POST',`/api/v1/assessments/${aTeacher.id}/assignments`,{schoolId:ids.school1,userIds:[],supervisorMessage:'',opensAt:past,closesAt:null,maxAttemptsOverride:1,...body},sess.csrf);
  step(label,true,`${x.status} ${x.text}`);
 }
}
// guest probes
const guest=await fetch(API+`/api/v1/assessment-assignments/mine`);step('guest mine',guest.status===401,String(guest.status));
const guestQ=await fetch(API+`/api/v1/questions/${ids.questions[0]}`);step('guest school question read',true,String(guestQ.status));
// student/parent question read leak (D6 regression)
for(const label of ['stuTarget','parent','independent']){
 const q=await S[label].call('GET',`/api/v1/questions/${ids.questions[0]}`);
 step(`question direct read ${label}`,true,`${q.status} hasCorrect=${q.text.includes('correctOption')} hasExplanation=${q.text.includes('الشرح السري')} ${q.text.slice(0,200)}`);
}
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-audit-part3.json',JSON.stringify(out,null,2));
console.log('DONE',out.steps.length);
