import fs from 'node:fs';
const setup=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json','utf8'));
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const ui=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const out={steps:[]};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,400)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,200)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,400)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,loginStatus:lr.status};}
const S={};
for(const k of ['supervisor','supervisorWhole','teacher','director','stuTarget','stuB','stuOther']) S[k]=await session(setup.emails[k]);
const exam=ui.assessment.id, school=setup.ids.school1;
let r=await S.supervisor.call('POST',`/api/v1/assessments/${exam}/assignments`,{schoolId:school,classIds:[setup.ids.classB],supervisorMessage:'fix-check-out'},S.supervisor.csrf);
step('class supervisor cannot target class B',r.status===409,`${r.status} ${r.text}`);
const msg='fix-check-'+Date.now();
const a1=await S.supervisor.call('POST',`/api/v1/assessments/${exam}/assignments`,{schoolId:school,classIds:[setup.ids.classA],supervisorMessage:msg},S.supervisor.csrf);
const a2=await S.supervisor.call('POST',`/api/v1/assessments/${exam}/assignments`,{schoolId:school,classIds:[setup.ids.classA],supervisorMessage:msg},S.supervisor.csrf);
step('duplicate assignment idempotent',a1.status<300&&a2.status<300&&a1.json?.assignment?.id&&a1.json.assignment.id===a2.json?.assignment?.id,`${a1.status}/${a2.status} ${a1.json?.assignment?.id} ${a2.json?.assignment?.id}`);
r=await S.teacher.call('GET',`/api/v1/assessments/${exam}/assignments?page=1&limit=20`);
step('unrelated teacher sees no assignments',(r.json?.items||[]).length===0,`${r.status} count=${(r.json?.items||[]).length}`);
r=await S.supervisorWhole.call('POST',`/api/v1/assessments/${exam}/assignments`,{schoolId:school,classIds:[setup.ids.classB],supervisorMessage:msg+'-whole'},S.supervisorWhole.csrf);
step('whole-school supervisor targets class B',r.status<300,`${r.status} ${r.text}`);
for(const [k,label] of [['stuTarget','target student'],['stuB','class B student'],['stuOther','other school student']]){
  const lr=await S[k].call('GET','/api/v1/assessment-assignments/mine?page=1&limit=50');
  const items=lr.json?.items||lr.json?.assignments||[];
  const count=items.filter(x=>(x.assessmentId||x.assessment_id)===exam).length;
  step(`${label} cards for exam`,k==='stuOther'?count===0:count===1,`${lr.status} count=${count}`);
}
// teacher creates draft in assigned subject if teaching subject matches exam subject
const qids=part1.ids.questions||[];
const payload={code:'DIR-TCH-'+Date.now().toString(36).toUpperCase(),ownerType:'teacher',version:{title:'اختبار معلم فحص الإصلاح',pathId:ui.assessment.pathId,subjectId:ui.assessment.subjectId,kind:'normal',normalMode:'exam',accessType:'private',maxAttempts:1,passingScore:50,optionLayout:'auto',presentation:{}},questions:qids.map((id,i)=>({questionId:id,questionVersion:1,sortOrder:i,points:1}))};
r=await S.teacher.call('POST','/api/v1/assessments',payload,S.teacher.csrf);
step('teacher unassigned subject still forbidden (setup subject mismatch)',r.status===403,`${r.status} ${r.text}`);
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-fix-2026-12-14.json',JSON.stringify(out,null,2));
console.log('passed',out.steps.filter(s=>s.ok).length,'/',out.steps.length);
