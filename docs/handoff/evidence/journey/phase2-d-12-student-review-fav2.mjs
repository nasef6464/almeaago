import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-review2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.locator('a[href="/dashboard?tab=quizzes"]').first().click(); await page.waitForTimeout(3500);
console.log('open result exact',await clickText(page,'عرض النتيجة',true,4500));
let body=await bodyText(page); out.result={url:page.url(),body:body.slice(0,2200),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-12-result');
console.log('RESULT',page.url(),'\n',body.slice(0,1500));
console.log('review',await clickText(page,/مراجعة الأسئلة/,false,4500));
body=await bodyText(page); out.review={url:page.url(),body:body.slice(0,4500),buttons:(await dump(page)).buttons.slice(0,70)};
await dshot(page,'phase2-d-12-review');
console.log('REVIEW',page.url(),'\n',body.slice(0,3200));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
const favBtns=page.locator('button').filter({hasText:/حفظ للمراجعة/});
console.log('fav btns',await favBtns.count());
if(await favBtns.count()){ await favBtns.first().click(); await page.waitForTimeout(3000); }
body=await bodyText(page); out.afterFav={body:body.slice(0,2500),buttons:(await dump(page)).buttons.slice(0,70)};
await dshot(page,'phase2-d-12-after-fav');
console.log('AFTER FAV\n',body.slice(0,1800)); console.log('BTNS',(await dump(page)).buttons.join(' | '));
step('fav-save-call',calls.some(c=>c.s<300),JSON.stringify(calls));
// favorites tab + select path
await page.goto(BASE+'/dashboard?tab=favorites',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
body=await bodyText(page); out.favBefore=body.slice(-2000);
const sels=page.locator('select:visible');
console.log('fav selects',await sels.count());
for(let i=0;i<await sels.count();i++){ console.log('sel',i,await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text))); }
if(await sels.count()){ await sels.first().selectOption({label:'مسار SAMAR-TEST المعدّل'}).catch(e=>console.log('sel err',String(e).slice(0,150))); await page.waitForTimeout(3500); }
body=await bodyText(page); out.favorites={url:page.url(),tail:body.slice(-3500),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-12-favorites');
console.log('FAVORITES\n',body.slice(-2800));
step('fav-listed',/سؤال SAMAR-TEST/.test(body),'');
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-12-student-review-fav2.json',{out,events});
await browser.close();
