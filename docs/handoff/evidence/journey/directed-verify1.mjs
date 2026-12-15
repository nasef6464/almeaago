import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,900)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,user:lr.json?.user};}
const sup=await session(part1.emails.supervisor);
let r=await sup.call('GET',`/api/v1/assessments?limit=100&schoolId=${part1.ids.school1}`);
console.log('sup list schoolId',r.status,JSON.stringify(r.json).slice(0,900));
const a=r.json.items?.[0];
if(a){
 console.log('assessment',a.id,a.code,a.workflowStatus,a.isPublished,a.revision);
 for(const [label,email] of Object.entries(part1.emails)){
  const s=await session(email);
  const mine=await s.call('GET','/api/v1/assessment-assignments/mine?page=1&limit=30');
  const get=await s.call('GET',`/api/v1/assessments/${a.id}`);
  const access=await s.call('GET',`/api/v1/assessments/${a.id}/access`);
  console.log(label,'mine',mine.status,(mine.json?.items||[]).map(x=>x.title||x.assessmentTitle||x.id),'get',get.status,'access',access.status,JSON.stringify(access.json).slice(0,200));
 }
 const assigns=await sup.call('GET',`/api/v1/assessments/${a.id}/assignments?page=1&limit=50`);
 console.log('assignments list',assigns.status,JSON.stringify(assigns.json).slice(0,1200));
 fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json',JSON.stringify({assessment:a,assignments:assigns.json},null,2));
}
