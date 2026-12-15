import fs from 'node:fs';
const setup=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json','utf8'));
const ui=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
const out={steps:[]};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,300)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,160)}`);};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,300)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});return{call,loginStatus:lr.status};}
const exam=ui.assessment.id;
for(const [k,label] of [['director','director'],['supervisorWhole','whole supervisor'],['supervisor','class supervisor']]){
  const s=await session(setup.emails[k]);
  const r=await s.call('GET',`/api/v1/assessments/${exam}/result-students?page=1&limit=100`);
  const items=r.json?.items||[];
  const ids=new Set(items.map(x=>x.studentId));
  step(`${label} student rows`,r.status===200&&items.length>0&&ids.size===items.length&&items.every(x=>x.studentName&&x.status),`${r.status} total=${r.json?.total} rows=${items.length} statuses=${items.map(x=>x.status+':'+x.score).join(',')}`);
  step(`${label} rows carry no answers`,!JSON.stringify(items).match(/correct|answer|explanation/i),'');
}
const teacher=await session(setup.emails.teacher);
let r=await teacher.call('GET',`/api/v1/assessments/${exam}/result-students?page=1&limit=100`);
step('wrong-subject teacher denied rows',r.status===404,`${r.status}`);
const stu=await session(setup.emails.stuTarget);
r=await stu.call('GET',`/api/v1/assessments/${exam}/result-students?page=1&limit=100`);
step('student denied rows',r.status===403,`${r.status}`);
const other=await session(setup.emails.stuOther);
r=await other.call('GET',`/api/v1/assessments/${exam}/result-students?page=1&limit=100`);
step('other-school student denied rows',r.status===403,`${r.status}`);
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-result-students-2026-12-14.json',JSON.stringify(out,null,2));
console.log('passed',out.steps.filter(s=>s.ok).length,'/',out.steps.length);
