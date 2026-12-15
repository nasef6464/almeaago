import { chromium } from '/home/hatch/workspace/projects/almeaago/apps/web/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const BASE='http://127.0.0.1:15173', API='http://127.0.0.1:18080';
const OUT='/home/hatch/workspace/tools/almeaa-stack/journey/viewport-2026-12-14';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const browser=await chromium.launch({args:['--disable-dev-shm-usage','--no-sandbox']});
const out=[];
async function login(email,w,h){
 const ctx=await browser.newContext({viewport:{width:w,height:h},locale:'ar-EG'});
 const page=await ctx.newPage(); page.__ev=[];
 page.on('pageerror',e=>page.__ev.push({t:'pageerror',x:String(e).slice(0,200)}));
 page.on('response',r=>{if(r.status()>=400)page.__ev.push({t:'http',s:r.status(),m:r.request().method(),u:r.url().replace(BASE,'').slice(0,140)})});
 await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(1500);
 await page.locator('input[placeholder*="example.com"]').first().fill(email);
 await page.locator('input[type=password]').first().fill('Almeaa@2026');
 await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click(); await page.waitForTimeout(3200);
 return {ctx,page};
}
const overflow=page=>page.evaluate(()=>({ov:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth,
 headerActions:[...document.querySelectorAll('header button,header a')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth}).map(e=>(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,30)).filter(Boolean).slice(-8)}));

for(const [vp,w,h] of [['1440',1440,900],['820',820,1180]]){
 for(const [role,email] of [['student','<redacted-email>'],['supervisor','<redacted-email>'],['teacher','<redacted-email>']]){
  const {ctx,page}=await login(email,w,h);
  const m=await overflow(page);
  await page.screenshot({path:`${OUT}/shots/after-${vp}-${role}-dashboard.png`});
  // dropdown: hover first nav item with chevron
  let dd='not-tried';
  const navItem=page.locator('header nav > div').nth(1);
  if(await navItem.count()){ await navItem.hover().catch(()=>{}); await page.waitForTimeout(900);
    dd=await page.evaluate(()=>{const els=[...document.querySelectorAll('header nav a')].filter(e=>{const r=e.getBoundingClientRect();return r.top>70&&r.width>0&&r.left>=0});return els.slice(0,4).map(e=>e.innerText.trim().slice(0,40));});
    await page.screenshot({path:`${OUT}/shots/after-${vp}-${role}-dropdown.png`}); }
  out.push({vp,role,...m,dropdownVisibleLinks:dd,ev:page.__ev.slice(0,10)});
  console.log(vp,role,'overflow',m.ov,'actions',JSON.stringify(m.headerActions),'dd',JSON.stringify(dd),'ev',JSON.stringify(page.__ev.slice(0,6)));
  await ctx.close();
 }
}

// Reject journey: resubmit REJNOTIFY exam via API, reject in UI at 820, author inbox at 1440
async function session(email){const jar=new Map();
 const call=async(method,path,body,csrf)=>{const r=await fetch(API+path,{method,headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:body?JSON.stringify(body):undefined});
  for(const x of r.headers.getSetCookie?.()||[]){const[kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}
  const text=await r.text();let json=null;try{json=JSON.parse(text)}catch{} return{status:r.status,json};};
 const lr=await call('POST','/api/v1/auth/login',{email,password:'<redacted>'});
 const cr=await call('GET','/api/v1/auth/csrf');
 return{call,csrf:cr.json?.csrfToken||lr.json?.csrfToken};}
const admin=await session('<redacted-email>');
const list=await admin.call('GET','/api/v1/assessments?limit=50');
const items=list.json?.items||list.json?.assessments||[];
const exam=items.find(a=>(a.code||'').startsWith('REJNOTIFY'));
console.log('exam found',!!exam,exam?.workflowStatus,exam?.code);
if(exam && exam.workflowStatus!=='pending_review'){
 const cur=await admin.call('GET',`/api/v1/assessments/${exam.id}`);
 const r=await admin.call('POST',`/api/v1/assessments/${exam.id}/workflow`,{expectedRevision:cur.json.assessment.revision,status:'pending_review',reviewerNotes:''},admin.csrf);
 console.log('resubmit',r.status);
}
{ const {ctx,page}=await login('<redacted-email>',820,1180);
 await page.goto(BASE+'/admin-dashboard/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2500);
 const search=page.locator('input[placeholder*="بحث"]').first();
 if(await search.count()){await search.fill('REJNOTIFY');await page.waitForTimeout(1800);}
 await page.getByRole('button',{name:/فتح \/ تعديل/}).first().click(); await page.waitForTimeout(2500);
 const rej=page.getByRole('button',{name:/رفض بملاحظات/}).first();
 console.log('reject exists',await rej.count()>0,'disabled',await rej.isDisabled().catch(()=>null));
 await rej.scrollIntoViewIfNeeded().catch(()=>{}); await page.waitForTimeout(600);
 await page.screenshot({path:`${OUT}/shots/820-admin-reject-area.png`});
 const m=await overflow(page); console.log('editor overflow',m.ov);
 // empty-notes click must not submit
 await rej.click().catch(()=>{}); await page.waitForTimeout(1000);
 console.log('empty-notes warning',(await page.locator('body').innerText()).includes('اكتب ملاحظات المراجعة قبل رفض'));
 const notes=page.locator('#assessment-review-notes');
 await notes.fill('ملاحظة فحص عرض التابلت: راجع صياغة السؤال الأول');
 await page.waitForTimeout(400);
 console.log('disabled after notes',await rej.isDisabled().catch(()=>null));
 await rej.click(); await page.waitForTimeout(2500);
 const body=await page.locator('body').innerText();
 console.log('notified notice',body.includes('أُرسل إشعار داخل المنصة إلى المؤلف'),'saved notice',body.includes('حُفظت ملاحظات المراجعة'));
 await page.screenshot({path:`${OUT}/shots/820-admin-after-reject.png`});
 out.push({rejectJourney:{overflow:m.ov,ev:page.__ev.slice(0,8)}});
 await ctx.close();
}
{ const {ctx,page}=await login(part1.emails.supervisor,1440,900);
 await page.goto(BASE+'/notifications',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
 const body=await page.locator('body').innerText();
 console.log('author inbox has rejection',body.includes('رُفض اختبارك'),'has notes',body.includes('فحص عرض التابلت'));
 const m=await overflow(page); console.log('author notifications overflow',m.ov);
 await page.screenshot({path:`${OUT}/shots/1440-author-notifications.png`});
 await ctx.close();
}
fs.writeFileSync(`${OUT}/recheck.json`,JSON.stringify(out,null,2));
await browser.close(); console.log('DONE');
