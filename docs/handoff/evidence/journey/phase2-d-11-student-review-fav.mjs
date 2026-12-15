import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-review');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
// sidebar: الاختبارات السابقة
console.log('prev tab',await clickText(page,/الاختبارات السابقة/,false,3500));
let body=await bodyText(page); out.prevTab={url:page.url(),tail:body.slice(-2800),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-11-prev-exams');
console.log('PREV',page.url(),'\n',body.slice(-2200));
// open result
console.log('open result',await clickText(page,/عرض النتيجة|النتيجة|مراجعة|اختبار SAMAR-TEST العادي/,false,4000));
body=await bodyText(page); out.result={url:page.url(),body:body.slice(0,2500),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-11-result-again');
console.log('RESULT',page.url(),'\n',body.slice(0,1800));
console.log('review btn',await clickText(page,/مراجعة الأسئلة|مراجعة الحلول/,false,4000));
body=await bodyText(page); out.review={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-11-review');
console.log('REVIEW',page.url(),'\n',body.slice(0,3000));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
console.log('save fav',await clickText(page,/^حفظ للمراجعة$/,true,3000));
body=await bodyText(page); out.afterFav={body:body.slice(0,2000),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-11-after-fav');
console.log('AFTER FAV btns',(await dump(page)).buttons.join(' | '));
// favorites: sidebar أسئلتي للمراجعة
await page.goto(BASE+'/dashboard',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
console.log('fav tab',await clickText(page,/أسئلتي للمراجعة/,false,3500));
body=await bodyText(page); out.favorites={url:page.url(),tail:body.slice(-3000),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-11-favorites');
console.log('FAVORITES',page.url(),'\n',body.slice(-2400));
step('fav-visible',/SAMAR-TEST/.test(body.slice(-3000)),'');
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-11-student-review-fav.json',{out,events});
await browser.close();
