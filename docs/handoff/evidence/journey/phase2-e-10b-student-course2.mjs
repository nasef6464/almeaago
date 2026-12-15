import {launch,newPage,loginE,dump,shot,save,events,BASE,body,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-student-course2');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-10b.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await page.goto(BASE+'/category/01a26c13-44c5-7a32-bd7e-622fee7020d1?subject=01a26c13-5cd9-72de-a847-0c2cd48fc72e',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(3400);
 const open=page.locator('button,a').filter({hasText:/فتح محتوى المسار/}).first();
 if(await open.count()){ await open.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
 await page.evaluate(()=>{
  const els=[...document.querySelectorAll('button,a')].filter(b=>b.innerText.trim()==='ابدأ');
  for(const b of els){let p=b;for(let i=0;i<6&&p;i++){if(p.innerText&&p.innerText.includes('دورة P3')&&p.innerText.length<600){b.click();return;}p=p.parentElement;}}
 });
 await page.waitForTimeout(4200);
 log.before=(await body(page)).slice(0,1600);
 const complete=page.getByRole('button',{name:'تحديد كمكتمل',exact:true}).first();
 log.completeCount=await complete.count();
 if(await complete.count()){ await complete.evaluate(e=>e.click()); await page.waitForTimeout(3600); }
 log.afterComplete=(await body(page)).slice(0,1800);
 console.log('afterComplete',log.afterComplete);
 await shot(page,'phase2-e-10-lesson-complete'); flush();
 // next lesson (video)
 const next=page.getByRole('button',{name:/الدرس التالي/}).first();
 if(await next.count()){ await next.evaluate(e=>e.click()); await page.waitForTimeout(4200); }
 log.videoPage={url:page.url(),tail:(await body(page)).slice(0,2400),iframes:await page.locator('iframe').count(),videos:await page.locator('video').count()};
 console.log('videoPage',JSON.stringify(log.videoPage));
 await shot(page,'phase2-e-10-student-video'); flush();
 // reload persistence of progress
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(4200);
 log.afterReload=(await body(page)).slice(0,1600);
 console.log('afterReload',log.afterReload);
 await shot(page,'phase2-e-10-course-reload'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
