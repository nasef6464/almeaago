import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-qapprove2');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),req:r.request().postData(),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(3000);
const btns=page.locator('button').filter({hasText:/^اعتماد$/});
console.log('approve btns',await btns.count());
for(let i=0;i<8;i++){
  const b=page.locator('button').filter({hasText:/^اعتماد$/}).first();
  if(!(await b.count())) break;
  await b.scrollIntoViewIfNeeded().catch(()=>{});
  await b.click({timeout:8000}).catch(e=>console.log('click err',String(e).slice(0,200)));
  await page.waitForTimeout(2400);
  console.log('clicked',i+1,'remaining',await page.locator('button').filter({hasText:/^اعتماد$/}).count());
  const body=await page.locator('body').innerText();
  const toast=body.match(/.{0,40}(تم|خطأ|conflict|Conflict|لا يمكن).{0,80}/g);
  if(toast) console.log('toast?',toast.slice(0,3));
}
await shot(page,'admin-questions-after-approve2');
console.log('calls',JSON.stringify(log.calls,null,1));
log.events=events.filter(e=>e.type!=='reqfailed');
save('36-qapprove2.json',log);
await browser.close();
