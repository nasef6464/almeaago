import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-qapprove');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,200);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(2800);
for(let i=0;i<6;i++){
  const approve=page.getByRole('button',{name:'اعتماد',exact:true}).first();
  if(!(await approve.count())) break;
  await approve.click(); await page.waitForTimeout(2200);
  console.log('approve click',i+1);
}
let body=await page.locator('body').innerText();
log.afterApprove=body.slice(body.indexOf('نص السؤال'),body.indexOf('نص السؤال')+1600);
console.log(log.afterApprove);
await shot(page,'admin-questions-approved');
// essay question type check (create one)
await page.getByRole('button',{name:'سؤال جديد',exact:true}).click();
await page.waitForTimeout(1400);
await page.getByLabel('كود السؤال الجديد').fill('SAMAR-Q5');
await page.getByLabel('نوع السؤال الجديد').selectOption({label:'مقالي'});
await page.waitForTimeout(700);
await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار SAMAR-TEST المعدّل'});
await page.waitForTimeout(500);
await page.getByLabel('مادة السؤال الجديد').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
await page.waitForTimeout(700);
await page.getByLabel('المهارة الرئيسية للسؤال').selectOption({label:'مهارة SAMAR-TEST'}).catch(()=>{});
await page.getByLabel('نص السؤال الجديد').fill('سؤال SAMAR-TEST الخامس المقالي: اشرح أهمية التخطيط للمذاكرة.');
const d=await dump(page);
log.essayForm={buttons:d.buttons.slice(0,30),tail:(await page.locator('body').innerText()).slice(-1500)};
await shot(page,'admin-question-essay-form');
await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click();
await page.waitForTimeout(2800);
await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(2800);
body=await page.locator('body').innerText();
log.essaySaved=body.includes('SAMAR-Q5');
console.log('essaySaved',log.essaySaved);
// approve essay too
const approve=page.getByRole('button',{name:'اعتماد',exact:true}).first();
if(await approve.count()){ await approve.click(); await page.waitForTimeout(2200); }
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('35-qapprove.json',log);
await browser.close();
