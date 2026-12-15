import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-bank-detail');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,200);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(3000);
for(let idx=0;idx<5;idx++){
  const detailBtns=page.locator('button').filter({hasText:/فتح وتفاصيل/});
  await detailBtns.nth(idx).scrollIntoViewIfNeeded().catch(()=>{});
  await detailBtns.nth(idx).click();
  await page.waitForTimeout(2000);
  // bank checkbox/label in detail panel
  const bankLbl=page.locator('label').filter({hasText:'بنك SAMAR-TEST'}).last();
  if(await bankLbl.count()){
    const cb=bankLbl.locator('input[type=checkbox]');
    const checked=await cb.isChecked().catch(()=>null);
    console.log('q',idx,'bank checked before',checked);
    if(!checked) await bankLbl.click().catch(()=>{});
    await page.waitForTimeout(500);
  }
  const saveBtn=page.getByRole('button',{name:'حفظ بنوك السؤال',exact:true});
  if(await saveBtn.count()){ await saveBtn.click(); await page.waitForTimeout(2000); }
  console.log('saved bank for idx',idx);
  await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3000);
}
await shot(page,'admin-bank-assigned');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('40-bank-detail.json',log);
await browser.close();
