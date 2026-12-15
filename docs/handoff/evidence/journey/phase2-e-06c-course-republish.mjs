import {launch,newPage,loginE,shot,save,events,BASE,body,nav,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-course-repub');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-06c.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content',3400);
 const ok=await page.evaluate(()=>{
  const els=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='نشر');
  for(const b of els){let p=b;for(let i=0;i<7&&p;i++){if(p.innerText&&p.innerText.includes('دورة P3')&&p.innerText.length<900){b.click();return true;}p=p.parentElement;}}
  return false;
 });
 log.clicked=ok; await page.waitForTimeout(3400);
 const b=await body(page); const idx=b.indexOf('دورة P3');
 log.after=b.slice(Math.max(0,idx-100),idx+400);
 console.log(ok,log.after);
 await shot(page,'phase2-e-06-course-republished'); flush();
}catch(e){ log.error=String(e).slice(0,500); console.log('ERR',log.error); flush(); }
await browser.close();
