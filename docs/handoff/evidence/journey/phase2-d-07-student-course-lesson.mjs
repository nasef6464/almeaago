import {launch,newPage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'p2-course');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
await login(page,'<redacted-email>'); await page.waitForTimeout(1200);
// natural: nav path -> subject -> courses tab -> ابدأ
await page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first().click(); await page.waitForTimeout(3000);
console.log('subject',await clickText(page,/مادة SAMAR-TEST/,false,3000));
const tab=page.locator('button').filter({hasText:/^الدورات$/}).first(); if(await tab.count()){await tab.click(); await page.waitForTimeout(2500);}
await dshot(page,'phase2-d-07-subject-courses');
// preview first?
console.log('preview',await clickText(page,/^معاينة$/,false,3000));
let body=await bodyText(page); out.preview={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons.slice(0,40)};
await dshot(page,'phase2-d-07-course-preview');
console.log('PREVIEW',page.url(),'\n',body.slice(0,2000));
// start learning from preview if button, else back and ابدأ
let started=await clickText(page,/ابدأ التعلم|ابدأ الدورة|متابعة التعلم|ابدأ الآن/,false,3500);
console.log('start-from-preview',started,page.url());
if(!page.url().includes('learn=')){
  await page.goBack().catch(()=>{}); await page.waitForTimeout(2500);
  const start=page.locator('a,button').filter({hasText:/^ابدأ$/}).first();
  if(await start.count()){ await start.click(); await page.waitForTimeout(3500); }
}
body=await bodyText(page);
const media=await page.evaluate(()=>({videos:document.querySelectorAll('video').length,iframes:[...document.querySelectorAll('iframe')].map(f=>f.src).slice(0,5)}));
out.lesson={url:page.url(),body:body.slice(0,3000),buttons:(await dump(page)).buttons.slice(0,40),media};
await dshot(page,'phase2-d-07-lesson');
console.log('LESSON',page.url(),JSON.stringify(media),'\n',body.slice(0,2000));
step('lesson-open',body.includes('درس SAMAR-TEST الثاني'),'videoElements='+media.videos);
console.log('complete',await clickText(page,/تحديد كمكتمل/,false,3500));
body=await bodyText(page); out.afterComplete=body.slice(0,2000); await dshot(page,'phase2-d-07-lesson-completed');
console.log('AFTER COMPLETE\n',body.slice(0,1400));
step('lesson-complete',/100%|1 من 1|مكتمل/.test(body),body.match(/إنجاز الدورة[^\n]*\n[^\n]*/)?.[0]||'');
await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
body=await bodyText(page); out.afterReload=body.slice(0,2000);
step('lesson-persist-reload',/100%/.test(body),body.slice(0,600).replace(/\n/g,' / '));
// my courses tab
await page.goto(BASE+'/dashboard?tab=my-courses',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
body=await bodyText(page); out.myCourses=body.slice(-2200); await dshot(page,'phase2-d-07-my-courses');
console.log('MY COURSES tail:\n',body.slice(-1600));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-07-student-course-lesson.json',{out,events});
await browser.close();
