import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-student-assess');
let log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
 await page.goto(BASE+'/assessments',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(9000);
 log.before={body:(await page.locator('body').innerText()).slice(-2500),inputs:(await dump(page)).inputs,buttons:(await dump(page)).buttons};
 // select path/subject SAMAR if selects exist
 const sels=page.locator('select');
 log.selCount=await sels.count();
 for(let i=0;i<await sels.count();i++){
   const opts=await sels.nth(i).locator('option').allInnerTexts().catch(()=>[]);
   log['sel'+i]=opts;
   const samar=opts.find(o=>o.includes('SAMAR'));
   if(samar){ await sels.nth(i).selectOption({label:samar}).catch(()=>{}); await page.waitForTimeout(4000); }
 }
 const body=await page.locator('body').innerText();
 log.after={hasLC3:body.includes('LC3'),body:body.slice(-3000),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-14-student-assessments');
 // directed tab
 const dir=page.locator('button').filter({hasText:/الاختبارات الموجهة|موجهة لك/}).first();
 if(await dir.count()){ await dir.click().catch(()=>{}); await page.waitForTimeout(6000);
   const b2=await page.locator('body').innerText();
   log.directed={hasLC3:b2.includes('LC3'),body:b2.slice(-3000),buttons:(await dump(page)).buttons,url:page.url()};
   await shot(page,'phase1-c-14-student-directed');
 }
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-14-student-assessments.json',log);
console.log(JSON.stringify({selCount:log.selCount,afterHasLC3:log.after?.hasLC3,afterBody:log.after?.body?.slice(-1500),directedHasLC3:log.directed?.hasLC3,directedBody:log.directed?.body?.slice(-1500),buttons:log.directed?.buttons||log.after?.buttons,error:log.error},null,1));
await browser.close();
