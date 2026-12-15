import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,900)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{call,csrf:cr.json?.csrfToken||lr.json?.csrfToken};}
const dir=await session(part1.emails.director);
const ws=await dir.call('GET',`/api/school-access/director/schools/${part1.ids.school1}/academic/assessments`);
console.log('director workspace',ws.status,JSON.stringify(ws.json).slice(0,1600));
for(const [label,email] of Object.entries(part1.emails)){
 const s=await session(email);const mine=await s.call('GET','/api/v1/assessment-assignments/mine?page=1&limit=50');
 console.log(label,mine.status,(mine.json?.items||[]).map(x=>x.title));
}
const teacher=await session(part1.emails.teacher);
for(const p of [`/api/v1/questions?page=1&limit=50&pathId=${part1.ids.path}&subjectId=${part1.ids.subject}&workflowStatus=approved`,`/api/v1/questions?page=1&limit=50&pathId=${part1.ids.path}&subjectId=${part1.ids.subject}&workflowStatus=approved&schoolId=${part1.ids.school1}`]){
 const r=await teacher.call('GET',p);console.log('teacher questions',p.includes('schoolId'),r.status,(r.json?.items||[]).length,r.text.slice(0,200));
}
