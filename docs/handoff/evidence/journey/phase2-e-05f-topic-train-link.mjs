import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-topic-train');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-05f.json',log);};
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/content?tab=foundation',3400);
 const row=page.locator('tr').filter({hasText:'موضوع P3'}).first();
 await row.getByRole('button',{name:/تعديل \/ روابط/}).evaluate(e=>e.click());
 await page.waitForTimeout(2400);
 const search=page.locator('input[placeholder*="ابحث عن اختبار"]').first();
 if(await search.count()){ await search.fill('P3'); await page.waitForTimeout(2400); }
 const sel=page.getByLabel('اختر تدريبًا للربط');
 const opts=await sel.locator('option').allInnerTexts().catch(()=>[]);
 log.opts=opts; console.log('opts',opts);
 const target=opts.find(o=>o.includes('تدريب P3'));
 if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(500);
   await page.getByRole('button',{name:'ربط التدريب',exact:true}).evaluate(e=>e.click());
   await page.waitForTimeout(3000); }
 log.after=(await body(page)).slice(-1600);
 console.log('after',log.after);
 step(log,'topic-link-training',!!target,target||'no option');
 await shot(page,'phase2-e-05-topic-train-linked'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
