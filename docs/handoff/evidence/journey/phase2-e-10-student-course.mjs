import {launch,newPage,loginE,dump,shot,save,events,BASE,body,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student-course');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-10.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await page.goto(BASE+'/category/01a26c13-44c5-7a32-bd7e-622fee7020d1?subject=01a26c13-5cd9-72de-a847-0c2cd48fc72e',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3400);
 const open=page.locator('button,a').filter({hasText:/فتح محتوى المسار/}).first();
 if(await open.count()){ await open.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
 // courses tab default; click ابدأ on P3 course card
 const clicked=await page.evaluate(()=>{
  const els=[...document.querySelectorAll('button,a')].filter(b=>b.innerText.trim()==='ابدأ');
  for(const b of els){let p=b;for(let i=0;i<6&&p;i++){if(p.innerText&&p.innerText.includes('دورة P3')&&p.innerText.length<600){b.click();return true;}p=p.parentElement;}}
  return false;
 });
 log.startClicked=clicked; await page.waitForTimeout(4200);
 log.coursePage={url:page.url(),tail:(await body(page)).slice(0,3400),buttons:(await dump(page)).buttons.slice(0,50)};
 console.log('coursePage',log.coursePage.url,log.coursePage.tail);
 await shot(page,'phase2-e-10-student-course'); flush();
 // enroll button if present
 const enroll=page.locator('button').filter({hasText:/التحاق|تسجيل في الدورة|اشترك|ابدأ الدورة|إضافة للسلة|شراء/}).first();
 log.enrollBtn=await enroll.count()?await enroll.innerText():'none';
 if(await enroll.count()){ await enroll.evaluate(e=>e.click()); await page.waitForTimeout(3800);
   log.afterEnroll={url:page.url(),tail:(await body(page)).slice(0,3000),buttons:(await dump(page)).buttons.slice(0,50)};
   console.log('afterEnroll',log.afterEnroll.tail);
   await shot(page,'phase2-e-10-course-enrolled'); flush();
 }
 // open text lesson
 const lesson=page.locator('button,a').filter({hasText:/درس P3 نصي/}).first();
 if(await lesson.count()){ await lesson.evaluate(e=>e.click()); await page.waitForTimeout(3800); }
 log.lessonPage={url:page.url(),tail:(await body(page)).slice(0,3200),buttons:(await dump(page)).buttons.slice(0,50)};
 console.log('lessonPage',log.lessonPage.url,log.lessonPage.tail);
 await shot(page,'phase2-e-10-student-lesson'); flush();
 const complete=page.locator('button').filter({hasText:/تحديد كمكتمل|إكمال الدرس|أنهيت الدرس|مكتمل/}).first();
 log.completeBtn=await complete.count()?await complete.innerText():'none';
 if(await complete.count()){ await complete.evaluate(e=>e.click()); await page.waitForTimeout(3400);
   log.afterComplete=(await body(page)).slice(0,2200);
   console.log('afterComplete',log.afterComplete);
   await shot(page,'phase2-e-10-lesson-complete'); flush();
 }
 // video lesson
 const vid=page.locator('button,a').filter({hasText:/درس P3 فيديو/}).first();
 if(await vid.count()){ await vid.evaluate(e=>e.click()); await page.waitForTimeout(4200);
   log.videoPage={url:page.url(),tail:(await body(page)).slice(0,2600),iframes:await page.locator('iframe').count()};
   console.log('videoPage',log.videoPage);
   await shot(page,'phase2-e-10-student-video'); flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
