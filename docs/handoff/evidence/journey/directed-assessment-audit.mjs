// Directed assessment audit on isolated local stack. Synthetic data only.
// Setup via API is recorded separately; UI journey attempts are natural entry.
import { launch, newPage, login, dump, BASE, sleep } from './lib.mjs';
import fs from 'node:fs';
const API='http://127.0.0.1:8080';
const PASS='Almeaa@2026';
const stamp=Date.now().toString(36);
const out={stamp,startedAt:new Date().toISOString(),steps:[],ui:{},ids:{}};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,600)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,220)}`);};
async function session(email){
 const jar=new Map();
 const call=async(method,path,body,csrf)=>{
  const r=await fetch(API+path,{method,headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:body?JSON.stringify(body):undefined});
  for(const c of r.headers.getSetCookie?.()||[]){const [kv]=c.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}
  const text=await r.text();let json=null;try{json=JSON.parse(text)}catch{}
  return {status:r.status,json,text:text.slice(0,500)};
 };
 const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});
 const cr=await call('GET','/api/v1/auth/csrf');
 return {email,call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,loginStatus:lr.status,user:lr.json?.user};
}
const admin=await session('<redacted-email>');
step('setup admin login',admin.loginStatus===200,admin.loginStatus);
async function makeSchool(label){
 const s=await admin.call('POST','/api/v1/schools',{name:`مدرسة موجه ${label} ${stamp}`,code:`DIR-${label}-${stamp}`},admin.csrf);
 const id=s.json?.school?.id;
 await admin.call('PUT',`/api/v1/schools/${id}/contract`,{status:'active',modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','SMART_CLASSROOM']},admin.csrf);
 return id;
}
async function makeClass(schoolId,name){
 const r=await admin.call('POST',`/api/v1/schools/${schoolId}/classes`,{name},admin.csrf);
 return r.json?.class?.id;
}
async function makeUser(name,role,schoolId,extra={}){
 const email=`dir-${name}-${stamp}@example.test`;
 const r=await admin.call('POST','/api/v1/auth/admin/users',{name:`موجه ${name}`,email,password:PASS,role,schoolId,...extra},admin.csrf);
 let user=r.json?.user;
 if(!user?.id){
  const f=await admin.call('GET',`/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`);
  user=f.json?.users?.[0];
 }
 step(`setup create ${name} ${role}`,!!user?.id,`status=${r.status} ${r.text}`);
 return {...user,email};
}
const school1=await makeSchool('أ'); const school2=await makeSchool('ب');
const classA=await makeClass(school1,'فصل أ موجه'); const classB=await makeClass(school1,'فصل ب موجه'); const classC=await makeClass(school2,'فصل ج موجه');
Object.assign(out.ids,{school1,school2,classA,classB,classC});
step('setup two schools three classes',school1&&school2&&classA&&classB&&classC,JSON.stringify(out.ids));
const director=await makeUser('director','school_admin',school1);
const supervisor=await makeUser('supervisor','supervisor',school1,{groupIds:[classA]});
const supervisorWhole=await makeUser('supwhole','supervisor',school1,{groupIds:[]});
const teacher=await makeUser('teacher','teacher',school1);
const stuTarget=await makeUser('target','student',school1);
const stuSame=await makeUser('sameclass','student',school1);
const stuB=await makeUser('classb','student',school1);
const stuOther=await makeUser('otherschool','student',school2);
const parent=await makeUser('parent','parent',school1,{linkedStudentIds:[stuTarget.id]});
const independent=await makeUser('independent','student',null);
Object.assign(out.ids,{director:director.id,supervisor:supervisor.id,supervisorWhole:supervisorWhole.id,teacher:teacher.id,stuTarget:stuTarget.id,stuSame:stuSame.id,stuB:stuB.id,stuOther:stuOther.id,parent:parent.id,independent:independent.id});
out.emails={director:director.email,supervisor:supervisor.email,supervisorWhole:supervisorWhole.email,teacher:teacher.email,stuTarget:stuTarget.email,stuSame:stuSame.email,stuB:stuB.email,stuOther:stuOther.email,parent:parent.email,independent:independent.email};
// director grant + placements + teacher assignment (setup API)
const grant=await admin.call('PUT',`/api/v1/schools/${school1}/directors/${director.id}`,{status:'active',permissions:['SCHOOL_OVERVIEW_VIEW','SCHOOL_STUDENTS_VIEW','SCHOOL_STUDENTS_ADD','SCHOOL_STUDENTS_MOVE_CLASS','SCHOOL_CLASSES_MANAGE','SCHOOL_TEACHERS_ASSIGN','SCHOOL_ASSESSMENTS_MANAGE','SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_REPORTS_DETAILED_VIEW']},admin.csrf);
step('setup director grant',grant.status<300,`${grant.status} ${grant.text}`);
const dirS=await session(director.email);
for(const [stu,cls,label] of [[stuTarget,classA,'target A'],[stuSame,classA,'same A'],[stuB,classB,'B'],[stuOther,classC,'other C']]){
 const schoolId=stu===stuOther?school2:school1;
 // other school student placement may need admin/other director; try director then admin endpoints recorded
 let r=await dirS.call('PUT',`/api/school-access/director/schools/${schoolId}/students/${stu.id}/class`,{classId:cls},dirS.csrf);
 step(`setup place ${label}`,r.status<300,`${r.status} ${r.text}`);
}
const taxonomy=await admin.call('GET','/api/v1/taxonomy/bootstrap?phase=core');
const subject=taxonomy.json?.subjects?.[0]||taxonomy.json?.core?.subjects?.[0];
out.ids.subject=subject?.id; out.subjectName=subject?.name;
const assignT=await admin.call('PUT',`/api/v1/schools/${school1}/assignments`,{teacherId:teacher.id,classId:classA,subjectId:subject?.id,status:'active'},admin.csrf);
step('setup teacher assignment A subject',assignT.status<300,`${assignT.status} ${assignT.text}`);
// approved questions available?
const qlist=await admin.call('GET','/api/v1/questions?limit=20&status=approved');
out.questionProbe={status:qlist.status,keys:Object.keys(qlist.json||{}),count:(qlist.json?.questions||qlist.json?.items||[]).length,text:qlist.text};
step('probe approved questions admin',qlist.status===200,JSON.stringify(out.questionProbe).slice(0,300));
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json',JSON.stringify(out,null,2));
console.log(JSON.stringify({ids:out.ids,emails:out.emails,subject:out.subjectName,questionProbe:out.questionProbe},null,2));
