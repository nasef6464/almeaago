import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-packages');
const log={calls:[],created:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,300);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/commerce"]').first().click();
await page.waitForTimeout(3200);
const pkgs=[
 {code:'SAMAR-PKG-EXAMS',name:'باقة SAMAR-TEST اختبارات فقط',price:'9900',scope:'الاختبارات'},
 {code:'SAMAR-PKG-PRACTICE',name:'باقة SAMAR-TEST تدريبات فقط',price:'7900',scope:'بنوك الأسئلة'},
 {code:'SAMAR-PKG-MOCKS',name:'باقة SAMAR-TEST محاكيات كلية',price:'12900',scope:'المحاكيات'},
 {code:'SAMAR-PKG-ALL',name:'باقة SAMAR-TEST مواد المسار كلها',price:'19900',scope:'كل المنصة'},
];
for(const p of pkgs){
  const body=await page.locator('body').innerText();
  if(body.includes(p.code)){ log.created.push({code:p.code,existed:true}); continue; }
  await page.getByLabel('كود الباقة').fill(p.code);
  await page.getByLabel('اسم الباقة').fill(p.name);
  await page.getByLabel('سعر الباقة بالهللة').fill(p.price);
  await page.getByLabel('نوع الباقة').selectOption({label:'عضوية أفراد (Membership)'});
  await page.getByLabel('مدة الصلاحية').selectOption({label:'شهري (30 يوماً)'});
  await page.getByLabel('نطاق محتوى الباقة').selectOption({label:p.scope});
  await page.getByRole('button',{name:'إنشاء الباقة',exact:true}).click();
  await page.waitForTimeout(2800);
  const after=await page.locator('body').innerText();
  log.created.push({code:p.code,scope:p.scope,visible:after.includes(p.code)||after.includes(p.name)});
  console.log(p.code,log.created[log.created.length-1]);
  await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200);
}
await shot(page,'admin-packages-created');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('56-packages.json',log);
await browser.close();
