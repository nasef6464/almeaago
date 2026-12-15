import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-dom');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04f.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 await page.getByLabel('مسار فلتر الأسئلة').selectOption({label:'مسار P3 SAMAR-TEST'}).catch(()=>{});
 await page.waitForTimeout(3000);
 log.dom=await page.evaluate(()=>{
   const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='اعتماد');
   return btns.map(b=>({disabled:b.disabled,aria:b.getAttribute('aria-label'),title:b.title,row:(b.closest('tr')?.innerText||'').slice(0,120),visible:b.getBoundingClientRect().height>0}));
 });
 console.log(JSON.stringify(log.dom,null,1));
 // click first enabled via DOM click (same handler a human click triggers) if playwright click blocked
 const clicked=await page.evaluate(()=>{
   const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()==='اعتماد'&&!x.disabled&&(x.closest('tr')?.innerText||'').includes('P3-Q1'));
   if(b){b.scrollIntoView();b.click();return true;} return false;
 });
 log.domClicked=clicked; console.log('domClicked',clicked);
 await page.waitForTimeout(3000);
 let d=await dump(page);
 log.after={buttons:d.buttons.slice(0,50),tail:(await body(page)).slice(-2000)};
 console.log('after tail',log.after.tail);
 await shot(page,'phase2-e-04-approve-dom'); flush();
}catch(e){ log.error=String(e).slice(0,500); console.log('ERR',log.error); flush(); }
await browser.close();
