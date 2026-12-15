import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={};
const ONLY=process.argv[2]||'teacher';
const routes={teacher:'/school-teacher-dashboard',director:'/school-director-dashboard',supervisor:'/supervisor-dashboard'};
const {ctx,page}=await newPage(browser,'c-'+ONLY+'-school');
try{
 await login(page,ONLY+'@almeaa.com'); await page.waitForTimeout(3000);
 log.landing={url:page.url(),body:(await page.locator('body').innerText()).slice(-2000)};
 await page.goto(BASE+routes[ONLY],{waitUntil:'domcontentloaded'}); await page.waitForTimeout(11000);
 let b=await page.locator('body').innerText();
 if(b.trim().length<50){ await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(11000); b=await page.locator('body').innerText(); }
 log.ui={url:page.url(),body:b.slice(-2800),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-20-'+ONLY+'-dashboard');
 // API negatives: own school vs fake/other school id
 log.api=await page.evaluate(async()=>{
   const own='018f0000-0000-7000-9000-000000000001', fake='018f0000-0000-7000-9000-000000000099';
   const out={};
   for(const [n,u] of [['rosterOwn',`/api/v1/schools/${own}/roster?page=1&limit=20&role=student`],['rosterOther',`/api/v1/schools/${fake}/roster?page=1&limit=20&role=student`],['classesOwn',`/api/v1/schools/${own}/classes?page=1&limit=100`],['classesOther',`/api/v1/schools/${fake}/classes?page=1&limit=100`],['context','/api/v1/schools/context']]){
     const r=await fetch(u,{credentials:'include'}); out[n]={status:r.status,body:(await r.text()).slice(0,300)};
   } return out;
 });
}catch(e){ log.error=String(e).slice(0,700); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-20-'+ONLY+'.json',log);
console.log(JSON.stringify({landing:log.landing?.url,ui:log.ui?.body?.slice(-1600),buttons:log.ui?.buttons,api:log.api,error:log.error},null,1));
await browser.close();
