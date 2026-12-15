import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const code=process.argv[2]; const place=process.argv[3]; // e.g. P3-TRAIN-1 التدريبات
const browser=await launch(); const {page}=await newPage(browser,'e-publish-'+code);
const log={steps:[],calls:[],code,place}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save(`phase2-e-05b-${code}.json`,log);};
async function openRow(){
  // find card/row containing code, click its فتح / تعديل
  const clicked=await page.evaluate((code)=>{
    const els=[...document.querySelectorAll('button')].filter(b=>/فتح \/ تعديل/.test(b.innerText));
    for(const b of els){ let p=b; for(let i=0;i<6&&p;i++){ if(p.innerText&&p.innerText.includes(code)&&p.innerText.length<700){ b.scrollIntoView({block:'center'}); b.click(); return true;} p=p.parentElement; } }
    return false;
  },code);
  await page.waitForTimeout(3000); return clicked;
}
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/assessments',3400);
 log.opened=await openRow(); console.log('opened',log.opened);
 for(const label of ['إرسال للمراجعة','اعتماد','نشر','نشر الاختبار']){
   const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
   if(await btn.count()){ await btn.evaluate(e=>e.click()); await page.waitForTimeout(3200);
     log['did_'+label]=(await dump(page)).buttons.slice(3,14);
     console.log('did',label,JSON.stringify(log['did_'+label])); flush();
   } else console.log('no',label);
 }
 await shot(page,`phase2-e-05-${code}-workflow`);
 const back=page.locator('button').filter({hasText:/العودة لمركز الاختبارات/}).first();
 if(await back.count()){ await back.evaluate(e=>e.click()); await page.waitForTimeout(3000); }
 await nav(page,'/admin-dashboard/assessments',3400);
 const b=await body(page); const idx=b.indexOf(code);
 log.listState=b.slice(Math.max(0,idx-200),idx+300);
 console.log('listState',log.listState); flush();
 // placement
 const clicked=await page.evaluate((code)=>{
   const els=[...document.querySelectorAll('button')].filter(x=>x.innerText.trim()==='أماكن الظهور');
   for(const btn of els){ let p=btn; for(let i=0;i<6&&p;i++){ if(p.innerText&&p.innerText.includes(code)&&p.innerText.length<700){ btn.scrollIntoView({block:'center'}); btn.click(); return true;} p=p.parentElement; } }
   return false;
 },code);
 log.placementClicked=clicked; await page.waitForTimeout(2400);
 let d=await dump(page);
 log.placementForm={buttons:d.buttons,inputs:d.inputs,tail:(await body(page)).slice(-2500)};
 console.log('placement inputs',JSON.stringify(d.inputs)); console.log('placement tail',log.placementForm.tail);
 await shot(page,`phase2-e-05-${code}-placement`); flush();
 if(clicked&&place){
   const selects=page.locator('select');
   if(await selects.count()>=1) await selects.nth(0).selectOption({label:place}).catch(e=>console.log('place sel',String(e).slice(0,120)));
   if(await selects.count()>=2) await selects.nth(1).selectOption({label:'مجاني في هذا المكان'}).catch(()=>{});
   const cb=page.locator('input[type=checkbox]').first();
   if(await cb.count()&&!(await cb.isChecked())) await cb.check().catch(()=>{});
   const add=page.getByRole('button',{name:'إضافة مكان الظهور',exact:true});
   if(await add.count()){ await add.evaluate(e=>e.click()); await page.waitForTimeout(3200); }
   log.placementAfter=(await body(page)).slice(-1500);
   console.log('placementAfter',log.placementAfter);
   await shot(page,`phase2-e-05-${code}-placement-added`); flush();
 }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
