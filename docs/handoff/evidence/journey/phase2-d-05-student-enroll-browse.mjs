import {launch,newPage,dump,events,BASE,login,save,brief,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {ctx,page}=await newPage(browser,'p2-student');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,250)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b.replace(/csrfToken[^,]*/g,'csrfToken:<redacted>')});}});
const out={steps:[],tabs:{}};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
const r=await login(page,'<redacted-email>');
step('login-p2',r.after.url.includes('/dashboard'),r.after.url);
await dshot(page,'phase2-d-05-student-landing');
// paths tab via sidebar link
await page.locator('a[href="/dashboard?tab=paths"]').first().click(); await page.waitForTimeout(2800);
let body=await bodyText(page); out.pathsBefore=body.slice(-2500); await dshot(page,'phase2-d-05-paths-before');
console.log('PATHS BEFORE tail:\n',body.slice(-1800));
// enroll: click تسجيل في المسار near SAMAR card if possible else modal select
const enrollBtns=page.locator('button').filter({hasText:/تسجيل في المسار|سجّل|التحق/});
console.log('enroll btns',await enrollBtns.count(), await enrollBtns.allInnerTexts().catch(()=>[]));
// try card-scoped: find container with SAMAR and button inside
let clicked=false;
const cards=page.locator('div').filter({hasText:'مسار SAMAR-TEST المعدّل'});
// fallback: click last enroll button then choose in select (proven flow)
if(await enrollBtns.count()){ await enrollBtns.last().click(); await page.waitForTimeout(1600); clicked=true; }
let d=await dump(page); out.enrollModal=brief(d); await dshot(page,'phase2-d-05-enroll-modal');
console.log('MODAL inputs',JSON.stringify(d.inputs)); console.log('MODAL btns',d.buttons.slice(0,15).join(' | '));
const sel=page.locator('select:visible').last();
if(await sel.count()){ await sel.selectOption({label:'مسار SAMAR-TEST المعدّل'}).catch(e=>console.log('sel err',String(e).slice(0,150))); await page.waitForTimeout(600); }
console.log('confirm',await clickText(page,'تأكيد التسجيل',true,3500));
body=await bodyText(page); out.pathsAfter=body.slice(-2500); await dshot(page,'phase2-d-05-paths-after');
console.log('PATHS AFTER tail:\n',body.slice(-1800));
step('enroll-samar-path',calls.some(c=>c.url.includes('enroll')&&c.s<300),JSON.stringify(calls));
// browse path category via top nav link
const pathLink=page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first();
if(await pathLink.count()){ await pathLink.click(); await page.waitForTimeout(3200); }
body=await bodyText(page); out.category={url:page.url(),body:body.slice(0,3500)}; await dshot(page,'phase2-d-05-category');
console.log('CATEGORY',page.url(),'\n',body.slice(0,2200));
// subject click if present
console.log('subject click',await clickText(page,/مادة SAMAR-TEST/,false,3200));
body=await bodyText(page); out.subject={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-05-subject');
console.log('SUBJECT',page.url(),'\n',body.slice(0,2200));
for(const tab of ['الدورات','التأسيس','التدريب','الاختبارات','المكتبة']){
  const btn=page.locator('button').filter({hasText:new RegExp('^'+tab+'$')}).first();
  let res='not-found';
  if(await btn.count()){ try{await btn.click({timeout:5000}); await page.waitForTimeout(2800); res='clicked';}catch(e){res='fail:'+String(e).slice(0,120);} }
  const b=await bodyText(page);
  const idx=b.indexOf('حالة الوصول');
  out.tabs[tab]={res,url:page.url(),main:(idx>=0?b.slice(idx):b.slice(-2200)).slice(0,2200),buttons:(await dump(page)).buttons.slice(0,30)};
  console.log('TAB',tab,res,JSON.stringify(out.tabs[tab].main.slice(0,900)));
  await dshot(page,'phase2-d-05-subject-'+tab);
}
out.calls=calls;
console.log('CALLS',JSON.stringify(calls));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-05-student-enroll-browse.json',{out,events});
await browser.close();
