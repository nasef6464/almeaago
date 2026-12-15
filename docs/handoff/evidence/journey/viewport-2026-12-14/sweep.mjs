import { chromium } from '/home/hatch/workspace/projects/almeaago/apps/web/node_modules/playwright/index.mjs';
import fs from 'node:fs';
const BASE='http://127.0.0.1:15173';
const OUT='/home/hatch/workspace/tools/almeaa-stack/journey/viewport-2026-12-14';
const results=[];
const browser=await chromium.launch({args:['--disable-dev-shm-usage','--no-sandbox']});

async function metrics(page){
 return await page.evaluate(()=>{
  const vw=innerWidth;
  const inScroller=el=>{let p=el.parentElement;while(p&&p!==document.body){const s=getComputedStyle(p);if(['auto','scroll'].includes(s.overflowX)&&p.scrollWidth>p.clientWidth+2)return true;p=p.parentElement;}return false;};
  const offenders=[];
  for(const el of document.querySelectorAll('body *')){
    const r=el.getBoundingClientRect(); if(r.width===0||r.height===0) continue;
    const s=getComputedStyle(el); if(s.display==='none'||s.visibility==='hidden'||s.position==='fixed'&&r.left<-50) continue;
    if((r.right>vw+2||r.left<-2)&&!inScroller(el)){
      // skip decorative huge backgrounds with no text/interaction
      const interactive=/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)||el.getAttribute('role');
      const text=(el.innerText||'').trim();
      if(!interactive&&!text) continue;
      if(el.children.length>3&&!interactive) continue;
      offenders.push({tag:el.tagName,cls:(el.className&&String(el.className).slice(0,80))||'',text:text.slice(0,60),left:Math.round(r.left),right:Math.round(r.right),w:Math.round(r.width)});
      if(offenders.length>=15) break;
    }
  }
  // covered check: visible buttons whose center hit-test is another element (not descendant)
  const covered=[];
  for(const b of document.querySelectorAll('button,a,input,select,textarea')){
    const r=b.getBoundingClientRect(); if(r.width<4||r.height<4) continue;
    if(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth) continue;
    const cx=Math.min(Math.max(r.left+r.width/2,1),innerWidth-1), cy=Math.min(Math.max(r.top+r.height/2,1),innerHeight-1);
    const hit=document.elementFromPoint(cx,cy);
    if(hit&&hit!==b&&!b.contains(hit)&&!hit.contains(b)){
      covered.push({text:(b.innerText||b.getAttribute('aria-label')||b.placeholder||'').trim().slice(0,50),by:hit.tagName+'.'+String(hit.className||'').slice(0,60)});
      if(covered.length>=10) break;
    }
  }
  return {dir:document.documentElement.dir||getComputedStyle(document.documentElement).direction,
    lang:document.documentElement.lang, vw, docScrollW:document.documentElement.scrollWidth,
    bodyScrollW:document.body.scrollWidth, hOverflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-vw,
    offenders, covered,
    headings:[...document.querySelectorAll('h1,h2')].map(e=>e.innerText.trim()).filter(Boolean).slice(0,5)};
 });
}

async function check(page,role,vp,name,path,shot=true){
 const evStart=page.__ev.length;
 if(path){ await page.goto(BASE+path,{waitUntil:'domcontentloaded'}).catch(e=>page.__ev.push({type:'navfail',text:String(e).slice(0,200)})); }
 await page.waitForTimeout(2000);
 const m=await metrics(page).catch(e=>({error:String(e).slice(0,200)}));
 const ev=page.__ev.slice(evStart);
 const rec={role,vp,name,path:path||new URL(page.url()).pathname,url:page.url(),...m,
   pageerrors:ev.filter(e=>e.type==='pageerror'),consoleErrors:ev.filter(e=>e.type==='console-error').slice(0,5),
   http5xx:ev.filter(e=>e.type==='http'&&e.status>=500),http4xx:ev.filter(e=>e.type==='http'&&e.status>=400&&e.status<500).slice(0,8)};
 if(shot){ const f=`shots/${vp}-${role}-${name}.png`; await page.screenshot({path:`${OUT}/${f}`}).catch(()=>{}); rec.shot=f; }
 results.push(rec); fs.writeFileSync(`${OUT}/results-${process.env.TAG||'all'}.json`,JSON.stringify(results,null,2));
 console.log(vp,role,name,'overflow='+m.hOverflow,'offenders='+(m.offenders?.length??'?'),'covered='+(m.covered?.length??'?'),'5xx='+rec.http5xx.length,'pageerr='+rec.pageerrors.length,'dir='+m.dir);
 return rec;
}

async function login(email,w,h){
 const ctx=await browser.newContext({viewport:{width:w,height:h},locale:'ar-EG'});
 const page=await ctx.newPage(); page.__ev=[];
 page.on('pageerror',e=>page.__ev.push({type:'pageerror',text:String(e).slice(0,300),url:page.url()}));
 page.on('console',m=>{if(m.type()==='error')page.__ev.push({type:'console-error',text:m.text().slice(0,300),url:page.url()})});
 page.on('response',r=>{if(r.status()>=400)page.__ev.push({type:'http',status:r.status(),method:r.request().method(),url:r.url().replace(BASE,'')})});
 await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(1600);
 await page.locator('input[placeholder*="example.com"]').first().fill(email);
 await page.locator('input[type=password]').first().fill('Almeaa@2026');
 await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
 await page.waitForTimeout(3200);
 return {ctx,page};
}

const roles=[
 ['student','<redacted-email>',[['reports','/reports'],['notifications','/notifications'],['classroom-join','/classroom/join'],['assessments','/assessments']]],
 ['teacher','<redacted-email>',[['classroom','/school-teacher-dashboard/classroom'],['classroom-teacher','/classroom/teacher'],['notifications','/notifications'],['reports','/reports']]],
 ['supervisor','<redacted-email>',[['notifications','/notifications'],['reports','/reports']]],
 ['parent','<redacted-email>',[['reports','/reports'],['notifications','/notifications']]],
 ['director','<redacted-email>',[['reports','/reports'],['notifications','/notifications']]],
];

for(const [vp,w,h] of [['1440',1440,900],['820',820,1180]].filter(x=>!process.env.VP||x[0]===process.env.VP)){
 // guest login
 if(!process.env.SKIP_GUEST){ const ctx=await browser.newContext({viewport:{width:w,height:h},locale:'ar-EG'}); const page=await ctx.newPage(); page.__ev=[];
   page.on('pageerror',e=>page.__ev.push({type:'pageerror',text:String(e).slice(0,300)}));
   page.on('response',r=>{if(r.status()>=400)page.__ev.push({type:'http',status:r.status(),url:r.url().replace(BASE,'')})});
   await check(page,'guest',vp,'login','/login'); await ctx.close(); }
 for(const [role,email,pages] of roles.filter(r=>!process.env.ROLES||process.env.ROLES.split(',').includes(r[0]))){
   const {ctx,page}=await login(email,w,h);
   await check(page,role,vp,'dashboard',null);
   for(const [name,path] of pages) await check(page,role,vp,name,path);
   await ctx.close();
 }
 // admin: assessment editor + reject dialog (open only, no submit) + reports
 if(process.env.SKIP_ADMIN) continue; const {ctx,page}=await login('<redacted-email>',w,h);
 await check(page,'admin',vp,'dashboard',null);
 await check(page,'admin',vp,'assessments','/admin-dashboard/assessments');
 // try open first editor/edit affordance
 const btns=await page.evaluate(()=>[...document.querySelectorAll('button,a')].filter(e=>e.getBoundingClientRect().width>0).map(e=>(e.innerText||'').trim().slice(0,60)).filter(Boolean));
 results.push({role:'admin',vp,name:'assessments-buttons',buttons:[...new Set(btns)].slice(0,60)});
 let opened=false;
 for(const pat of [/تعديل|تحرير|فتح المحرر|المحرر/,/مراجعة/]){
   const b=page.getByRole('button',{name:pat}).first();
   if(await b.count()){ await b.scrollIntoViewIfNeeded().catch(()=>{}); await b.click({timeout:8000}).catch(()=>{}); await page.waitForTimeout(2500); opened=true; break; }
 }
 await check(page,'admin',vp,'assessment-editor-opened-'+opened,null);
 const rej=page.getByRole('button',{name:/رفض بملاحظات/}).first();
 const rejInfo={exists:await rej.count()>0};
 if(rejInfo.exists){
   rejInfo.disabledBeforeNotes=await rej.isDisabled().catch(()=>null);
   await rej.scrollIntoViewIfNeeded().catch(()=>{});
   // click only if enabled would submit?? check handler: notes empty -> error, no submit. Only click when notes empty.
   const notes=page.locator('#assessment-review-notes');
   rejInfo.notesExists=await notes.count()>0;
   if(rejInfo.notesExists) rejInfo.notesValue=await notes.inputValue().catch(()=>'?');
   if(!rejInfo.disabledBeforeNotes && (!rejInfo.notesValue)){
     await rej.click({timeout:8000}).catch(()=>{}); await page.waitForTimeout(1200);
     rejInfo.afterEmptyClickText=(await page.locator('body').innerText()).includes('اكتب ملاحظات المراجعة قبل رفض');
   }
   await check(page,'admin',vp,'reject-notes-area',null);
 }
 results.push({role:'admin',vp,name:'reject-dialog',...rejInfo});
 await check(page,'admin',vp,'reports','/admin-dashboard/reports');
 await check(page,'admin',vp,'classroom','/admin-dashboard/classroom');
 await ctx.close();
}
fs.writeFileSync(`${OUT}/results.json`,JSON.stringify(results,null,2));
console.log('DONE',results.length);
await browser.close();
