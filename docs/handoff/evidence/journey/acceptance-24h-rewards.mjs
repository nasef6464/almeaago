// Local-only: complete the entitled synthetic video lesson, check rewards grant once.
import fs from 'node:fs';
const API='http://127.0.0.1:8080', PASS='Almeaa@2026';
const vid=JSON.parse(fs.readFileSync(new URL('./approved-video-lesson-2026-12-14.json',import.meta.url),'utf8'));
const stamp=vid.stamp.toLowerCase();
const email=`avideo-entitled-${stamp}@example.test`;
const lessonId='01a27a99-b7a3-700d-ae01-cccf8f09d823';
const courseId='01a27a99-b763-79b9-b867-83e87981ef23';
const jar=new Map();
async function call(m,p,b,c){const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const[kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,400)};}
const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});
const cr=await call('GET','/api/v1/auth/csrf');const csrf=cr.json?.csrfToken;
console.log('login',lr.status);
const before=await call('GET','/api/v1/rewards/me?limit=50');
console.log('rewards before',before.status,JSON.stringify(before.json).slice(0,300));
const comp=await call('POST',`/api/v1/learning-progress/lessons/${lessonId}/complete`,{contextType:'course',courseId,topicId:''},csrf);
console.log('complete',comp.status,comp.text);
await new Promise(r=>setTimeout(r,2500));
const after=await call('GET','/api/v1/rewards/me?limit=50');
console.log('rewards after',after.status,JSON.stringify(after.json).slice(0,500));
const comp2=await call('POST',`/api/v1/learning-progress/lessons/${lessonId}/complete`,{contextType:'course',courseId,topicId:''},csrf);
await new Promise(r=>setTimeout(r,1500));
const after2=await call('GET','/api/v1/rewards/me?limit=50');
console.log('complete again',comp2.status);
console.log('rewards after2',after2.status,JSON.stringify(after2.json).slice(0,500));
const xp=j=>JSON.stringify(j||{}).match(/"xp":(\d+)|"totalXp":(\d+)|"points":(\d+)/)?.slice(1).find(Boolean);
console.log('XP before/after/after2',xp(before.json),xp(after.json),xp(after2.json));
