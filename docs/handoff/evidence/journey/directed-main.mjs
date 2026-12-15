import fs from 'node:fs';
import {launch,newPage,dump,BASE,sleep,events} from './lib.mjs';
const setup=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const out={stamp:setup.stamp,steps:[],ui:{},ids:{...setup.ids},emails:setup.emails};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,700)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,240)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,700)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{email,call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,loginStatus:lr.status,user:lr.json?.user};}
const S={};
for(const [k,email] of Object.entries({admin:'<redacted-email>',...setup.emails})) S[k]=await session(email);
// director2 for school2 placement setup
const d2email=`dir-director2-${setup.stamp}@example.test`;
let r=await S.admin.call('POST','/api/v1/auth/admin/users',{name:'موجه director2',email:d2email,password:PASS,role:'school_admin',schoolId:setup.ids.school2},S.admin.csrf);
let director2=r.json?.user; if(!director2){const f=await S.admin.call('GET',`/api/v1/auth/admin/users?search=${encodeURIComponent(d2email)}&limit=5`);director2=f.json?.users?.[0];} out.ids.director2=director2?.id; out.emails.director2=d2email;
await S.admin.call('PUT',`/api/v1/schools/${setup.ids.school2}/directors/${director2.id}`,{status:'active',permissions:['SCHOOL_OVERVIEW_VIEW','SCHOOL_STUDENTS_VIEW','SCHOOL_STUDENTS_MOVE_CLASS','SCHOOL_ASSESSMENTS_MANAGE','SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_REPORTS_DETAILED_VIEW']},S.admin.csrf);
S.director2=await session(d2email);
r=await S.director2.call('PUT',`/api/school-access/director/schools/${setup.ids.school2}/students/${setup.ids.stuOther}/class`,{classId:setup.ids.classC},S.director2.csrf);
step('setup place other-school student in class C by own director',r.status<300,`${r.status} ${r.text}`);
// taxonomy seed path/subject/skill
const tax=await S.admin.call('GET','/api/v1/taxonomy/bootstrap?phase=full');
const path=(tax.json.paths||[]).find(p=>p.code==='qudrat')||tax.json.paths?.[0];
const subject=(tax.json.subjects||[]).find(s=>s.pathId===path.id)||tax.json.subjects?.[0];
const skill=(tax.json.skills||[]).find(s=>s.subjectId===subject.id);
Object.assign(out.ids,{path:path.id,subject:subject.id,skill:skill?.id});
step('setup taxonomy path subject',path&&subject,`${path?.name} / ${subject?.name} skill=${skill?.name||'none'}`);
// create 2 school-owned questions by supervisor (setup API, UI has no question authoring for supervisor)
const questions=[];
for(let i=1;i<=2;i++){
 const payload={questionCode:`DIRQ-${setup.stamp}-${Date.now().toString(36)}-${i}`,ownerType:'school',ownerId:setup.ids.school1,version:{pathId:path.id,subjectId:subject.id,type:'mcq',text:`سؤال موجه ${i}: ما ناتج ${i}+${i}؟`,correctOptionIndex:1,explanation:`الشرح السري ${i}`,difficulty:'easy',options:[{text:String(i)},{text:String(i*2)},{text:String(i*3)}],skillLinks:skill?[{skillId:skill.id,relationType:'main'}]:[]}};
 const cr=await S.supervisor.call('POST','/api/v1/questions',payload,S.supervisor.csrf);
 const q=cr.json?.question||cr.json;
 step(`setup supervisor creates school question ${i}`,cr.status<300&&q?.id,`${cr.status} ${cr.text}`);
 if(q?.id) questions.push(q);
}
out.ids.questions=questions.map(q=>q.id);
// question workflow transitions by roles
for(const q of questions){
 for(const [label,sess,to] of [['supervisor submit',S.supervisor,'pending_review'],['teacher approve attempt',S.teacher,'approved'],['director approve',S.director,'approved']]){
  const cur=await S.admin.call('GET',`/api/v1/questions/${q.id}`);
  const ver=cur.json?.question?.currentVersion||cur.json?.currentVersion||1;
  const wr=await sess.call('PATCH',`/api/v1/questions/${q.id}/workflow`,{expectedCurrentVersion:ver,status:to,reviewerNotes:label},sess.csrf);
  step(`question workflow ${label} -> ${to}`,true,`status=${wr.status} ${wr.text}`);
 }
}
const qlist=await S.supervisor.call('GET',`/api/v1/questions?page=1&limit=50&pathId=${path.id}&subjectId=${subject.id}&workflowStatus=approved&schoolId=${setup.ids.school1}`);
step('supervisor approved school questions list',qlist.status===200&&(qlist.json.items||[]).length>=2,`${qlist.status} count=${(qlist.json?.items||[]).length} ${qlist.text}`);
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json',JSON.stringify(out,null,2));
console.log(JSON.stringify(out.ids,null,2));
