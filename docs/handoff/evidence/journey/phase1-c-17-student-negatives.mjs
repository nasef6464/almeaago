import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const log={calls:[],steps:{}};
const ATTEMPT='01a26c21-c4f2-78a2-a36b-8406346a8a03';
async function rolePage(role,fn){
 const {ctx,page}=await newPage(browser,'c-'+role);
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({role,m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
 try{ await login(page,role+'@almeaa.com'); await page.waitForTimeout(2500); await fn(page); }
 catch(e){ log.steps[role+'Error']=String(e).slice(0,600); }
 await ctx.close().catch(()=>{});
}
const ONLY=process.argv[2]||'all';
if(ONLY==='all'||ONLY==='student') await rolePage('student',async page=>{
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515&tab=exams',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(12000);
 let b=await page.locator('body').innerText();
 if(!b.includes('LC3')){ await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(12000); b=await page.locator('body').innerText(); }
 log.steps.maxList={tail:b.slice(b.indexOf('اختبار SAMAR-TEST العادي')),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-17-max-attempts');
 // click exhausted / unavailable buttons if enabled
 for(const label of ['استُنفدت المحاولات','غير متاح']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
   log.steps[label]={exists:await btn.count()>0,enabled:await btn.isEnabled().catch(()=>null)};
   if(await btn.count()&&log.steps[label].enabled){ await btn.click().catch(()=>{}); await page.waitForTimeout(4000); log.steps[label].after={url:page.url(),body:(await page.locator('body').innerText()).slice(-1200)}; }
 }
 // paid mock page
 await page.goto(BASE+'/mock-exams',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(10000);
 b=await page.locator('body').innerText();
 log.steps.mockList={hasPaid:b.includes('محاكي SAMAR-TEST المدفوع'),tail:b.slice(-2000),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-17-paid-mock-list');
 const startMock=await page.evaluate(()=>{
   const btns=[...document.querySelectorAll('button,a')].filter(x=>/ابدأ|بدء|دخول/.test(x.innerText||''));
   for(const btn of btns){ let el=btn; for(let i=0;i<8&&el;i++){ if(el.innerText&&el.innerText.includes('محاكي SAMAR-TEST المدفوع')){ btn.click(); return 'clicked:'+btn.innerText; } el=el.parentElement; } }
   return 'not-found:'+btns.map(x=>x.innerText).join('|').slice(0,300);
 });
 log.steps.mockStartClick=startMock; await page.waitForTimeout(6000);
 log.steps.mockAfter={url:page.url(),body:(await page.locator('body').innerText()).slice(-1800),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-17-paid-mock-after');
 // fake result id
 await page.goto(BASE+'/assessment-results/018f0000-0000-7000-8000-000000000099',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(8000);
 log.steps.fakeResult={url:page.url(),body:(await page.locator('body').innerText()).slice(-1500)};
 await shot(page,'phase1-c-17-fake-result');
});
for(const role of ['teacher','coach','parent'].filter(r=>ONLY==='all'||ONLY===r)){
 await rolePage(role,async page=>{
   await page.goto(BASE+'/assessment-results/'+ATTEMPT,{waitUntil:'domcontentloaded'}); await page.waitForTimeout(9000);
   const b=await page.locator('body').innerText();
   log.steps[role+'Result']={url:page.url(),showsScore:b.includes('100%')||b.includes('100٪'),showsTitle:b.includes('LC3'),body:b.slice(-1600),buttons:(await dump(page)).buttons};
   await shot(page,'phase1-c-17-'+role+'-other-result');
 });
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-17-'+ONLY+'.json',log);
console.log(JSON.stringify({maxTail:log.steps.maxList?.tail?.slice(0,1200),exhausted:log.steps['استُنفدت المحاولات'],unavailable:log.steps['غير متاح'],mockHas:log.steps.mockList?.hasPaid,mockClick:log.steps.mockStartClick,mockAfter:log.steps.mockAfter,fake:log.steps.fakeResult,teacher:log.steps.teacherResult,coach:log.steps.coachResult,parent:log.steps.parentResult,calls:log.calls,errors:Object.keys(log.steps).filter(k=>k.includes('Error'))},null,1));
await browser.close();
