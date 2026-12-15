import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-paid-mock');
const log={calls:[],steps:{}};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); }});
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
 await page.goto(BASE+'/mock-exams',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(12000);
 let b=await page.locator('body').innerText();
 if(b.trim().length<100){ await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(12000); b=await page.locator('body').innerText(); }
 log.steps.list={hasPaid:b.includes('محاكي SAMAR-TEST المدفوع'),body:b.slice(-3000),buttons:(await dump(page)).buttons};
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?tab=mock-exams',{waitUntil:'domcontentloaded'}); log.steps.openMock='direct-samar-category'; await page.waitForTimeout(10000); b=await page.locator('body').innerText();
 log.steps.mockInside={hasPaid:b.includes('محاكي SAMAR-TEST المدفوع'),body:b.slice(-3000),buttons:(await dump(page)).buttons,url:page.url()};
 await shot(page,'phase1-c-26-mock-list');
 const clicked=await page.evaluate(()=>{
   const els=[...document.querySelectorAll('button,a')].filter(x=>/ابدأ|بدء الاختبار|دخول الاختبار/.test(x.innerText||''));
   for(const el of els){ let p=el; for(let i=0;i<9&&p;i++){ if(p.innerText&&p.innerText.includes('محاكي SAMAR-TEST المدفوع')){ el.click(); return 'clicked:'+el.innerText; } p=p.parentElement; } }
   return 'not-found:'+els.map(e=>e.innerText).join('|').slice(0,400);
 });
 log.steps.click=clicked; await page.waitForTimeout(8000);
 log.steps.after={url:page.url(),body:(await page.locator('body').innerText()).slice(-2200),buttons:(await dump(page)).buttons};
 await shot(page,'phase1-c-26-mock-after');
}catch(e){ log.error=String(e).slice(0,700); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-26-paid-mock-ui.json',log);
console.log(JSON.stringify({hasPaid:log.steps.list?.hasPaid,listTail:log.steps.list?.body?.slice(-1500),click:log.steps.click,after:log.steps.after,calls:log.calls,error:log.error},null,1));
await browser.close();
