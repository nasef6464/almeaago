import fs from 'node:fs';
const setup=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json','utf8'));
const API='http://127.0.0.1:8080',PASS='Almeaa@2026';
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const [kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,800)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{call,csrf:cr.json?.csrfToken||lr.json?.csrfToken,user:lr.json?.user};}
for(const [label,email] of [['admin','<redacted-email>'],['director',setup.emails.director],['supervisor',setup.emails.supervisor],['teacher',setup.emails.teacher],['coach','<redacted-email>']]){
 const s=await session(email);
 for(const path of ['/api/v1/questions?limit=5','/api/v1/questions?limit=5&status=approved',`/api/v1/questions?limit=5&subjectId=${setup.ids.subject}`,`/api/v1/assessments?limit=5&ownerSchoolId=${setup.ids.school1}`,'/api/v1/assessments?limit=5']){
  const r=await s.call('GET',path);
  const arr=r.json?.questions||r.json?.items||r.json?.assessments||[];
  console.log(label,path,r.status,'count',arr.length,'first',JSON.stringify(arr[0]||r.json).slice(0,350));
 }
}
const admin=await session('<redacted-email>');
const tax=await admin.call('GET','/api/v1/taxonomy/bootstrap?phase=core');
console.log('taxonomy keys',Object.keys(tax.json||{}),JSON.stringify(tax.json).slice(0,1200));
for(const [label,email] of [['supervisor',setup.emails.supervisor],['director',setup.emails.director],['teacher',setup.emails.teacher]]){
 const s=await session(email);
 const p=`/api/v1/questions?page=1&limit=50&pathId=018f0000-0000-7000-a000-000000000001&subjectId=018f0000-0000-7000-b000-000000000001&workflowStatus=approved&schoolId=${setup.ids.school1}`;
 const r=await s.call('GET',p); console.log('seedq',label,r.status,(r.json?.items||[]).length,JSON.stringify((r.json?.items||[])[0]||r.json).slice(0,300));
}
