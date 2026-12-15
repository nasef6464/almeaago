import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-mock-create');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,250);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/assessments"]').first().click();
await page.waitForTimeout(2800);
if(!(await page.locator('body').innerText()).includes('SAMAR-MOCK-1')){
 await page.getByRole('button',{name:/اختبار جديد/}).first().click();
 await page.waitForTimeout(1800);
 const mockBtn=page.locator('button').filter({hasText:/محاكي قياس رسمي/}).first();
 await mockBtn.click(); await page.waitForTimeout(1000);
 await page.locator('input[placeholder*="EXAM-TAH"]').fill('SAMAR-MOCK-1');
 await page.locator('input[placeholder*="الاختبار المحاكي الشامل"]').fill('محاكي SAMAR-TEST المدفوع');
 await page.locator('textarea').first().fill('تعليمات المحاكي SAMAR-TEST');
 await page.getByLabel('مسار الاختبار').selectOption({label:'مسار SAMAR-TEST المعدّل'});
 await page.waitForTimeout(900);
 await page.getByLabel('مادة الاختبار').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
 await page.waitForTimeout(600);
 await shot(page,'admin-mock-step1');
 await page.getByRole('button',{name:/الانتقال للخطوة 2/}).click(); await page.waitForTimeout(1800);
 // custom section
 const addSec=page.locator('button').filter({hasText:/إضافة قسم مخصص/}).first();
 if(await addSec.count()){ await addSec.click(); await page.waitForTimeout(1500); }
 let d=await dump(page);
 log.sectionForm={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-2500)};
 console.log('section buttons',JSON.stringify(d.buttons));
 console.log('section inputs',JSON.stringify(d.inputs));
 console.log('section tail',log.sectionForm.tail);
 await shot(page,'admin-mock-section');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('50-mock.json',log);
await browser.close();
