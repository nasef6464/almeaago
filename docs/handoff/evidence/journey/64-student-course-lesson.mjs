import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-course');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
await page.goto(BASE+'/category/01a26b80-c874-742b-aede-a75fbf4ef9da?subject=01a26b81-8de9-7037-814f-81e24dfab515',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(3000);
const detail=page.locator('a').filter({hasText:/^ابدأ$/}).first();
if(await detail.count()){ await detail.click(); await page.waitForTimeout(3200); }
let body=await page.locator('body').innerText();
log.detail={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons,links:(await dump(page)).links.slice(0,20)};
console.log('detail',JSON.stringify(log.detail));
await shot(page,'student-course-detail');
log.events=events.filter(e=>e.type!=='reqfailed');
save('64-course.json',log);
await browser.close();
