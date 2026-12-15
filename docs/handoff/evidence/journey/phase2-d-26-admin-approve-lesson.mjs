import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-approve-lesson');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
console.log('review tab',await clickText(page,/^اعتماد المحتوى$/,true,4000));
// map approve buttons to nearest preceding title text
const mapping=await page.evaluate(()=>{
  const btns=[...document.querySelectorAll('button')].filter(b=>b.innerText.trim()==='اعتماد');
  return btns.map((b,i)=>{
    let el=b; let txt='';
    for(let k=0;k<6&&el;k++){ el=el.parentElement; if(el && /درس P2|دورة SAMAR/.test(el.innerText||'')){ txt=el.innerText.slice(0,200); break; } }
    return {i,ctx:txt};
  });
});
console.log('approve mapping',JSON.stringify(mapping,null,1)); out.mapping=mapping;
const target=mapping.find(m=>/درس P2/.test(m.ctx) && !/دورة SAMAR/.test(m.ctx));
console.log('target',target);
if(target){
  const btns=page.locator('button').filter({hasText:/^اعتماد$/});
  await btns.nth(target.i).click(); await page.waitForTimeout(4000);
}
let body=await bodyText(page); out.after=body.slice(-3500); await dshot(page,'phase2-d-26-lesson-approved');
console.log('AFTER\n',body.slice(-2600));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-26-admin-approve-lesson.json',{out,events});
await browser.close();
