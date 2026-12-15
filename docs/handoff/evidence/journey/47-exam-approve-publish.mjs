import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-exam-ap');
const log={calls:[],actions:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/assessments"]').first().click();
await page.waitForTimeout(2800);
await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click();
await page.waitForTimeout(2800);
for(const label of ['إرسال للمراجعة','اعتماد','نشر','نشر الاختبار','اعتماد ونشر']){
  const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
  if(await btn.count()){
    await btn.click(); await page.waitForTimeout(2800);
    const d=await dump(page);
    log.actions.push({label,buttons:d.buttons.slice(3,10),tail:(await page.locator('body').innerText()).slice(-600)});
    console.log('did',label,'buttons now',JSON.stringify(d.buttons.slice(3,12)));
  } else console.log('no button',label);
}
await shot(page,'admin-exam1-workflow-done');
// back to list
const back=page.locator('button').filter({hasText:/العودة لمركز الاختبارات/}).first();
if(await back.count()){ await back.click(); await page.waitForTimeout(2500); }
const body=await page.locator('body').innerText();
log.list=body.slice(body.indexOf('الاختبارات المعروضة'),body.indexOf('الاختبارات المعروضة')+800);
console.log('list',log.list);
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('47-exam-ap.json',log);
await browser.close();
