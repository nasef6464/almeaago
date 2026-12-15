import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const code=process.argv[2]; const place=process.argv[3];
const browser=await launch(); const {page}=await newPage(browser,'e-place-'+code);
const log={steps:[],calls:[],code,place}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save(`phase2-e-05e-${code}.json`,log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/assessments',3600);
 const clicked=await page.evaluate((code)=>{const els=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='أماكن الظهور');
  for(const btn of els){let p=btn;for(let i=0;i<6&&p;i++){if(p.innerText&&p.innerText.includes(code)&&p.innerText.length<700){btn.scrollIntoView({block:'center'});btn.click();return true;}p=p.parentElement;}}return false;},code);
 log.clicked=clicked; await page.waitForTimeout(2600);
 let d=await dump(page);
 log.form={inputs:d.inputs,tail:(await body(page)).slice(-1800)};
 console.log('clicked',clicked,'tail',log.form.tail);
 await shot(page,`phase2-e-05-${code}-placement`); flush();
 if(clicked){
   const selects=page.locator('select');
   await selects.nth(0).selectOption({label:place}).catch(e=>console.log('sel',String(e).slice(0,100)));
   if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
   const cb=page.locator('input[type=checkbox]').first();
   if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
   await page.getByRole('button',{name:'إضافة مكان الظهور',exact:true}).evaluate(e=>e.click());
   await page.waitForTimeout(3400);
   log.after=(await body(page)).slice(-1500);
   console.log('after',log.after);
   await shot(page,`phase2-e-05-${code}-placement-added`); flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
