import fs from 'node:fs';
import { launch, newPage, BASE, shot, events } from './lib.mjs';
const API='http://127.0.0.1:8080'; const PASS='Almeaa@2026';
const out={steps:[]}; const step=(n,ok,d='')=>{out.steps.push({n,ok:!!ok,d:String(d).slice(0,400)});console.log(`${ok?'PASS':'FAIL'} ${n} ${String(d).slice(0,200)}`)};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const[kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1))}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,600)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');return{call,csrf:cr.json?.csrfToken,login:lr.status}}
async function uiLogin(page,email){await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await page.waitForTimeout(1600);await page.locator('input[type=email],input[placeholder*="example.com"]').first().fill(email);await page.locator('input[type=password]').first().fill(PASS);await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();await page.waitForTimeout(3000)}
const admin=await session('<redacted-email>'); step('admin login',admin.login===200,admin.login);
// assessment list fields
let r=await admin.call('GET','/api/v1/assessments?limit=5');
const items=r.json?.items||r.json?.assessments||[];
step('assessment list has honest fields', r.status===200 && items.every(i=>'questionCount' in i && 'timeLimitSeconds' in i && Array.isArray(i.targetClassNames)), `status=${r.status} n=${items.length} first=${JSON.stringify(items[0]||{}).slice(0,220)}`);
// pending question reject guard
r=await admin.call('GET','/api/v1/questions?workflowStatus=pending_review&limit=5');
const qs=r.json?.items||r.json?.questions||[];
step('pending questions list bounded',r.status===200,`status=${r.status} n=${qs.length}`);
if(qs[0]){const q=qs[0];const ver=q.currentVersion||q.version||1;
  const bad=await admin.call('PATCH',`/api/v1/questions/${q.id}/workflow`,{expectedCurrentVersion:ver,status:'rejected',reviewerNotes:''},admin.csrf);
  step('reject question without notes blocked',bad.status===400,`${bad.status} ${bad.text.slice(0,160)}`);
} else step('reject question without notes blocked',false,'no pending question in seed (API guard covered by Go tests)');
// pending lessons reject guard via content list
r=await admin.call('GET','/api/v1/lessons?workflowStatus=pending_review&limit=5');
const ls=r.json?.items||r.json?.lessons||[];
if(ls[0]){const bad=await admin.call('PATCH',`/api/v1/lessons/${ls[0].id}/workflow`,{status:'rejected',reviewerNotes:'  '},admin.csrf);
  step('reject lesson without notes blocked',bad.status===400,`${bad.status} ${bad.text.slice(0,160)}`);
} else step('reject lesson without notes blocked',false,`no pending lesson status=${r.status} (Go tests cover)`);
const browser=await launch();
// teacher picker
{const{ctx,page}=await newPage(browser,'teacher');await uiLogin(page,'<redacted-email>');
 await page.goto(BASE+'/school-teacher-dashboard',{waitUntil:'domcontentloaded'});await page.waitForTimeout(3500);
 const body=await page.locator('body').innerText();
 step('teacher workspace no Forbidden',!body.includes('Forbidden'),page.url());
 const tab=page.getByRole('button',{name:/اختباراتي وتكليفاتي/}).first(); if(await tab.count()){await tab.click();await page.waitForTimeout(3000);} const create=page.getByRole('button',{name:/إنشاء اختبار جديد/}).first();
 if(await create.count()){await create.click();await page.waitForTimeout(1500);const opt=page.getByText(/إنشاء بالمواصفات/).first();if(await opt.count()){await opt.click();await page.waitForTimeout(3500);}const b2=await page.locator('body').innerText();
   step('teacher picker no Forbidden',!b2.includes('Forbidden'),b2.slice(0,200).replace(/\n/g,' '));
   await shot(page,'livefix-teacher-picker');
 } else step('teacher picker no Forbidden',false,'create button not found: '+body.slice(0,200).replace(/\n/g,' '));
 await ctx.close();}
// supervisor logout + header overlap
{const{ctx,page}=await newPage(browser,'supervisor');await uiLogin(page,'<redacted-email>');
 await page.goto(BASE+'/supervisor-dashboard',{waitUntil:'domcontentloaded'});await page.waitForTimeout(3500);
 const overlap=await page.evaluate(()=>{const els=[...document.querySelectorAll('header a,header button')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.top<140});let bad=0;for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i].getBoundingClientRect(),b=els[j].getBoundingClientRect();const ox=Math.min(a.right,b.right)-Math.max(a.left,b.left),oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(ox>4&&oy>4&&!els[i].contains(els[j])&&!els[j].contains(els[i]))bad++}return{bad,n:els.length,sw:document.documentElement.scrollWidth,iw:innerWidth}});
 step('header no overlap 1440',overlap.bad===0&&overlap.sw<=overlap.iw,JSON.stringify(overlap));
 await shot(page,'livefix-supervisor');
 const outBtn=page.getByRole('button',{name:/تسجيل الخروج/}).first();
 step('supervisor logout button exists',await outBtn.count()>0,'');
 if(await outBtn.count()){await outBtn.click();await page.waitForTimeout(2500);const b=await page.locator('body').innerText();
   step('supervisor logout works',/تسجيل الدخول/.test(b)&&!page.url().includes('supervisor-dashboard'),page.url());}
 await ctx.close();}
// admin approval queue includes questions label/dialog
{const{ctx,page}=await newPage(browser,'admin');await uiLogin(page,'<redacted-email>');
 await page.goto(BASE+'/admin-dashboard/content?tab=review',{waitUntil:'domcontentloaded'});await page.waitForTimeout(4000);
 const body=await page.locator('body').innerText();
 step('approval queue renders',/اعتماد|مراجعة/.test(body),body.slice(0,200).replace(/\n/g,' '));
 const rej=page.getByRole('button',{name:/^رفض/}).first();
 if(await rej.count()){await rej.click();await page.waitForTimeout(1200);
   const dlg=await page.locator('textarea').count();
   step('reject opens in-page dialog',dlg>0,`textareas=${dlg}`);
   await shot(page,'livefix-reject-dialog');
 } else step('reject opens in-page dialog',false,'no pending item to reject in seed');
 await ctx.close();}
await browser.close();
out.events=events.filter(e=>e.type==='pageerror'||(e.type==='http'&&e.status>=500)).slice(0,20);
fs.writeFileSync(new URL('./live-journey-fixes-2026-12-15.json',import.meta.url),JSON.stringify(out,null,2));
console.log('TOTAL',out.steps.filter(s=>s.ok).length+'/'+out.steps.length,'badEvents',out.events.length);
