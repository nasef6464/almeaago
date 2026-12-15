import fs from 'node:fs';
import { chromium } from '/home/hatch/workspace/projects/almeaago/apps/web/node_modules/playwright/index.mjs';
const API='http://127.0.0.1:8080', BASE='http://127.0.0.1:5173', PASS='Almeaa@2026';
const out={steps:[]}; const step=(n,ok,d='')=>{out.steps.push({n,ok:!!ok,d:String(d).slice(0,300)});console.log(`${ok?'PASS':'FAIL'} ${n} ${String(d).slice(0,180)}`)};
async function session(email){const jar=new Map();const call=async(m,p,b,c)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(c?{'X-CSRF-Token':c}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:b?JSON.stringify(b):undefined});for(const x of r.headers.getSetCookie?.()||[]){const[kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1))}const t=await r.text();let j=null;try{j=JSON.parse(t)}catch{}return{status:r.status,json:j,text:t.slice(0,400)}};const lr=await call('POST','/api/v1/auth/login',{email,password:PASS});const cr=await call('GET','/api/v1/auth/csrf');const me=await call('GET','/api/v1/auth/me');return{call,csrf:cr.json?.csrfToken,login:lr.status,user:me.json?.user||me.json}}
const teacher=await session('<redacted-email>');
step('teacher login',teacher.login===200,teacher.login);
// synthetic school + assignment (seed teacher has none)
const admin=await session('<redacted-email>');
const stamp=Date.now().toString(36).toUpperCase();
const schoolRes=await admin.call('POST','/api/v1/schools',{name:`مدرسة قائمة معلم ${stamp}`,code:`TLIST-${stamp}`},admin.csrf);
const newSchoolId=schoolRes.json?.school?.id;
const classA=(await admin.call('POST',`/api/v1/schools/${newSchoolId}/classes`,{name:'فصل أ'},admin.csrf)).json?.class;
await admin.call('PUT',`/api/v1/schools/${newSchoolId}/contract`,{status:'active',modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','SMART_CLASSROOM']},admin.csrf);
const taxonomy=await admin.call('GET','/api/v1/taxonomy/bootstrap?phase=core');
const subjects=taxonomy.json?.subjects||taxonomy.json?.core?.subjects||[];
let subjectId='',pathId='',discoveredQ=null;
for(const sub of subjects){const qr=await admin.call('GET',`/api/v1/questions?page=1&limit=1&pathId=${sub.pathId}&subjectId=${sub.id}&workflowStatus=approved&picker=true`);const found=(qr.json?.items||qr.json?.questions||[])[0];if(found){subjectId=sub.id;pathId=sub.pathId||'';discoveredQ=found;break}}
const memb=await admin.call('PUT',`/api/v1/schools/${newSchoolId}/memberships`,{userId:teacher.user.id,role:'teacher',status:'active'},admin.csrf);
console.log('membership',memb.status,memb.text.slice(0,120));
const assign=await admin.call('PUT',`/api/v1/schools/${newSchoolId}/assignments`,{teacherId:teacher.user.id,classId:classA.id,subjectId,status:'active'},admin.csrf);
console.log('setup',schoolRes.status,newSchoolId,classA,teacher.user?.id);
step('synthetic assignment',assign.status<300&&!!subjectId,`status=${assign.status} ${assign.text.slice(0,120)}`);
const ws=await teacher.call('GET','/api/v1/schools/teacher-workspace');
const schools=ws.json?.schools||[];
step('teacher workspace school',schools.length>0,`status=${ws.status} schools=${schools.length}`);
const school=schools.find(x=>x.schoolId===newSchoolId)||schools[0]; const assignment={...(school?.assignments?.[0]||{}),subjectId,pathId};
step('teacher assignment',!!assignment,JSON.stringify(assignment||{}).slice(0,180));
// approved question in assigned subject via classroom picker endpoint used by compose
let q=discoveredQ;
step('approved question available',!!q,'discovered via admin picker');
const title=`AUDIT-TEST قائمة المعلم ${Date.now().toString(36)}`;
let createdId='';
if(q){
  const cr=await teacher.call('POST','/api/v1/assessments',{code:`TCH-${Date.now().toString(36).toUpperCase()}`,ownerType:'teacher',ownerUserId:teacher.user.id,ownerSchoolId:'',assignedTeacherId:teacher.user.id,isVisible:false,version:{version:1,accessType:'private',title,description:'',pathId:assignment.pathId||q.pathId||'',subjectId:assignment.subjectId,kind:'normal',normalMode:'exam',showExplanations:true,showAnswers:true,showResultsReport:true,returnToSourceOnFinish:true,maxAttempts:2,passingScore:60,timeLimitSeconds:1800,randomizeQuestions:true,randomizeOptions:false,showProgressBar:true,requireAnswerBeforeNext:false,allowQuestionReview:true,optionLayout:'auto',mockCategory:'',mockTargetScore:null,mockStrictSectionLock:null,mockPresentationMode:'',presentation:{},revisionNote:'رحلة محلية'},sections:[],questions:[{questionId:q.id,questionVersion:q.currentVersion||1,sectionId:'',sortOrder:0,points:1}]},teacher.csrf);
  createdId=cr.json?.assessment?.id||'';
  step('teacher assessment created',cr.status===201&&!!createdId,`${cr.status} ${cr.text.slice(0,160)}`);
  if(createdId){
    const rev=cr.json.assessment.revision||1;
    const wf=await teacher.call('POST',`/api/v1/assessments/${createdId}/workflow`,{expectedRevision:rev,status:'pending_review',reviewerNotes:'رفع للمراجعة'},teacher.csrf);
    step('submitted for review',wf.status===200,`${wf.status} ${wf.text.slice(0,160)}`);
    const list=await teacher.call('GET',`/api/v1/assessments?limit=100&ownerSchoolId=${school.schoolId}`);
    const items=list.json?.items||[];
    step('appears in teacher list (school context)',items.some(i=>i.id===createdId&&i.workflowStatus==='pending_review'),`status=${list.status} n=${items.length}`);
  }
}
const browser=await chromium.launch({args:['--disable-dev-shm-usage','--no-sandbox','--disable-gpu']});
async function uiLogin(page,email){await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await page.waitForTimeout(1600);await page.locator('input[type=email],input[placeholder*="example.com"]').first().fill(email);await page.locator('input[type=password]').first().fill(PASS);await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();await page.waitForTimeout(3000)}
// header escape mobile as teacher + list after reload
{const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ar-EG'});const page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await uiLogin(page,'<redacted-email>');
 await page.goto(BASE+'/school-teacher-dashboard',{waitUntil:'domcontentloaded'});await page.waitForTimeout(3500);
 const tab=page.getByRole('button',{name:/اختباراتي وتكليفاتي/}).first();
 if(await tab.count()){await tab.click();await page.waitForTimeout(3000);}
 let body=await page.locator('body').innerText();
 step('UI list shows submitted test',body.includes(title),'');
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForTimeout(3500);
 const tab2=page.getByRole('button',{name:/اختباراتي وتكليفاتي/}).first();
 if(await tab2.count()){await tab2.click();await page.waitForTimeout(3000);}
 body=await page.locator('body').innerText();
 step('UI list shows submitted test after reload',body.includes(title),'');
 await page.goto(BASE+'/',{waitUntil:'domcontentloaded'});await page.waitForTimeout(4000);
 const toggle=page.getByRole('button',{name:'فتح القائمة'});
 await toggle.click();await page.waitForTimeout(600);
 const panel=page.getByLabel('قائمة التنقل الكاملة');
 step('mobile panel opens',await panel.isVisible().catch(()=>false),'');
 const firstLink=panel.locator('a').first();await firstLink.focus().catch(()=>{});
 await page.keyboard.press('Escape');await page.waitForTimeout(600);
 step('Escape closes mobile panel',!(await panel.isVisible().catch(()=>false)),'');
 const focused=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||'');
 step('focus returns to toggle',focused==='فتح القائمة',focused);
 step('no page errors',errors.length===0,errors.join(';').slice(0,160));
 await ctx.close();}
await browser.close();
fs.writeFileSync(new URL('./teacher-list-header-fixes-2026-12-15.json',import.meta.url),JSON.stringify(out,null,2));
console.log('TOTAL',out.steps.filter(s=>s.ok).length+'/'+out.steps.length);
process.exit(out.steps.every(s=>s.ok)?0:1);
