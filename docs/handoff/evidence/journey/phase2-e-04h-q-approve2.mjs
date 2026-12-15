import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-approve2');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04h.json',log);};
async function domClickInRow(code,text){
 return await page.evaluate(({code,text})=>{
   const b=[...document.querySelectorAll('button')].find(x=>x.innerText.trim()===text&&!x.disabled&&(x.closest('tr')?.innerText||'').includes(code));
   if(!b) return 'not-found';
   b.scrollIntoView({block:'center'});
   const r=b.getBoundingClientRect();
   const top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
   const info={topTag:top?.tagName,topClass:String(top?.className||'').slice(0,120),isSelf:top===b||b.contains(top)};
   b.click();
   return info;
 },{code,text});
}
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 for(const code of ['P3-Q2','P3-Q3','P3-Q4','P3-Q5','P3-Q7']){
   await page.getByLabel('بحث بنك الأسئلة').fill(code); await page.waitForTimeout(2800);
   log[code+' click']=await domClickInRow(code,'اعتماد');
   await page.waitForTimeout(3000);
   const row=page.locator('tr').filter({hasText:code}).first();
   log[code+' after']=await row.innerText().catch(()=>'no-row');
   console.log(code,JSON.stringify(log[code+' click']),'approved?',log[code+' after'].includes('معتمد'));
   flush();
 }
 await shot(page,'phase2-e-04-questions-approved2');
 // Q6: send to review then reject
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q6'); await page.waitForTimeout(2800);
 const row6=page.locator('tr').filter({hasText:'P3-Q6'}).first();
 await row6.locator('button').filter({hasText:/فتح وتفاصيل/}).first().evaluate(e=>e.click());
 await page.waitForTimeout(2800);
 let d=await dump(page); log.q6detailButtons=d.buttons;
 console.log('q6 buttons',JSON.stringify(d.buttons.filter(b=>/مراجعة|رفض|اعتماد|أرشفة|حفظ|بنوك/.test(b))));
 const send=page.getByRole('button',{name:/إرسال للمراجعة/}).last();
 if(await send.count()){ await send.evaluate(e=>e.click()); await page.waitForTimeout(3000); }
 d=await dump(page); log.q6pendingButtons=d.buttons;
 console.log('q6 pending buttons',JSON.stringify(d.buttons.filter(b=>/مراجعة|رفض|اعتماد|أرشفة/.test(b))));
 await shot(page,'phase2-e-04-q6-pending'); flush();
 const rej=page.getByRole('button',{name:/رفض/}).last();
 if(await rej.count()){ await rej.evaluate(e=>e.click()); await page.waitForTimeout(3000);
   d=await dump(page); log.q6rejectDialog={buttons:d.buttons.slice(-20),tail:(await body(page)).slice(-1200)};
   console.log('reject dialog',JSON.stringify(log.q6rejectDialog.buttons));
   const conf=page.getByRole('button',{name:/تأكيد/}).last();
   if(await conf.count()&&await conf.isVisible().catch(()=>false)){ await conf.evaluate(e=>e.click()); await page.waitForTimeout(2800); }
 }
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3400);
 await page.getByLabel('بحث بنك الأسئلة').fill('P3-Q6'); await page.waitForTimeout(2800);
 const r6=page.locator('tr').filter({hasText:'P3-Q6'}).first();
 log.q6final=await r6.innerText().catch(()=>'no-row');
 console.log('q6 final',log.q6final);
 await shot(page,'phase2-e-04-q6-rejected'); flush();
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
