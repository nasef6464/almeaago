import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-mock-fix');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,200);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/assessments"]').first().click();
await page.waitForTimeout(2800);
await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click();
await page.waitForTimeout(2800);
// back to draft
const back=page.locator('button').filter({hasText:/إعادة للمسودة/}).first();
if(await back.count()){ await back.click(); await page.waitForTimeout(2800); }
let body=await page.locator('body').innerText();
console.log('after back-to-draft buttons',JSON.stringify((await dump(page)).buttons.slice(3,12)));
// if returned to list, reopen
if(body.includes('الاختبارات المعروضة')){
  await page.locator('button').filter({hasText:/فتح \/ تعديل/}).first().click();
  await page.waitForTimeout(2800);
}
await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1800);
await page.getByRole('button',{name:/الانتقال للخطوة 3/}).click(); await page.waitForTimeout(2500);
await page.getByLabel('قسم السؤال 1').selectOption({label:'قسم SAMAR-TEST الأول'});
await page.getByLabel('قسم السؤال 2').selectOption({label:'قسم SAMAR-TEST الأول'});
await page.getByLabel('قسم السؤال 3').selectOption({label:'قسم SAMAR-TEST الثاني'});
await page.getByLabel('قسم السؤال 4').selectOption({label:'قسم SAMAR-TEST الثاني'});
await page.waitForTimeout(500);
await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
await page.waitForTimeout(3500);
body=await page.locator('body').innerText();
log.afterSave=body.slice(body.indexOf('الاختبارات المعروضة'),body.indexOf('الاختبارات المعروضة')+700);
console.log('afterSave',log.afterSave);
await shot(page,'admin-mock-fixed');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('53-mock-fix.json',log);
await browser.close();
