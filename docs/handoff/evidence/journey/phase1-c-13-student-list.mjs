import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'c-student-list');
let log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){ log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')}); }});
try{
 await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
 await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(10000);
 const tab=page.locator('button').filter({hasText:/^الاختبارات$/}).first();
 if(await tab.count()){ await tab.click(); await page.waitForTimeout(8000); }
 const body=await page.locator('body').innerText();
 log={...log,url:page.url(),hasLC3:body.includes('LC3'),hasSAMAR:body.includes('SAMAR'),body:body.slice(-3500),buttons:(await dump(page)).buttons,links:(await dump(page)).links};
 await shot(page,'phase1-c-13-student-tests');
}catch(e){ log.error=String(e).slice(0,900); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('phase1-c-13-student-list.json',log);
console.log(JSON.stringify({url:log.url,hasLC3:log.hasLC3,body:log.body?.slice(-2000),buttons:log.buttons,error:log.error},null,1));
await browser.close();
