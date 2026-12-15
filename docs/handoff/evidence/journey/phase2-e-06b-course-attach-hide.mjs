import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-course-hide');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-06b.json',log);};
async function clickInCard(text,btnText){
 return await page.evaluate(({text,btnText})=>{
  const els=[...document.querySelectorAll('button')].filter(b=>b.innerText.includes(btnText));
  for(const b of els){let p=b;for(let i=0;i<7&&p;i++){if(p.innerText&&p.innerText.includes(text)&&p.innerText.length<900){b.scrollIntoView({block:'center'});b.click();return true;}p=p.parentElement;}}
  return false;
 },{text,btnText});
}
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content',3400);
 log.unpublishClicked=await clickInCard('دورة P3','إلغاء النشر');
 await page.waitForTimeout(3400);
 let b0=await body(page); let i0=b0.indexOf('دورة P3');
 log.afterUnpublish=b0.slice(Math.max(0,i0-100),i0+400);
 console.log('afterUnpublish',log.afterUnpublish);
 await shot(page,'phase2-e-06-course-unpublished'); flush();
 // attach training in builder
 await clickInCard('دورة P3','تعديل / المنهج'); await page.waitForTimeout(3000);
 const selects=page.locator('select');
 log.selectCount=await selects.count();
 for(let i=0;i<await selects.count();i++){
   const opts=await selects.nth(i).locator('option').allInnerTexts().catch(()=>[]);
   if(opts.some(o=>o.includes('P3-TRAIN-1'))){
     const target=opts.find(o=>o.includes('P3-TRAIN-1'));
     await selects.nth(i).selectOption({label:target}); await page.waitForTimeout(700);
     log.attachTarget=target; break;
   }
 }
 const attach=page.getByRole('button',{name:/إرفاق الاختبار بالقسم/}).first();
 if(await attach.count()){ await attach.evaluate(e=>e.click()); await page.waitForTimeout(3000); }
 log.afterAttach=(await body(page)).slice(-1200);
 console.log('afterAttach',log.afterAttach);
 await shot(page,'phase2-e-06-course-attach'); flush();
 const close=page.getByRole('button',{name:/إغلاق باني الدورة/});
 if(await close.count()){ await close.evaluate(e=>e.click()); await page.waitForTimeout(2400); }
 await nav(page,'/admin-dashboard/content',3400);
 // republish
 log.republishClicked=await clickInCard('دورة P3','نشر');
 await page.waitForTimeout(3400);
 b=await body(page); idx=b.indexOf('دورة P3');
 log.afterRepublish=b.slice(Math.max(0,idx-100),idx+400);
 console.log('afterRepublish',log.afterRepublish);
 await shot(page,'phase2-e-06-course-republished'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
