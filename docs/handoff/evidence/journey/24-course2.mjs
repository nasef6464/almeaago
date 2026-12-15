import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-course2');
const log={calls:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,200);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
// lesson2 visible before approval
await page.locator('a[href="/admin-dashboard/content?tab=lessons"]').first().click();
await page.waitForTimeout(2200);
if(!(await page.locator('body').innerText()).includes('درس SAMAR-TEST الثاني')){
 await page.getByRole('button',{name:/إضافة درس جديد/}).click(); await page.waitForTimeout(1000);
 await page.locator('input').first().fill('درس SAMAR-TEST الثاني');
 const s=page.locator('select');
 await s.nth(0).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(500);
 await s.nth(1).selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(700);
 await s.nth(2).selectOption({label:'نص / مقال'}); await page.waitForTimeout(900);
 const tas=page.locator('textarea');
 for(let i=0;i<await tas.count();i++) await tas.nth(i).fill('محتوى الدرس الثاني SAMAR-TEST للطالب.').catch(()=>{});
 const skill=page.locator('button,label').filter({hasText:'مهارة SAMAR-TEST'}).first();
 if(await skill.count()) await skill.click().catch(()=>{});
 const vis=page.locator('label').filter({hasText:'ظاهر على المنصة'}).first();
 if(await vis.count()) await vis.click().catch(()=>{});
 await page.getByRole('button',{name:'حفظ وإرسال للمراجعة',exact:true}).click();
 await page.waitForTimeout(2600);
}
let body=await page.locator('body').innerText();
log.lesson2Row=body.slice(body.indexOf('درس SAMAR-TEST الثاني')-20,body.indexOf('درس SAMAR-TEST الثاني')+300);
console.log('lesson2',log.lesson2Row);
// approve lesson2 (اعتماد button in its row: last اعتماد)
const approvals=page.getByRole('button',{name:'اعتماد',exact:true});
console.log('approvals',await approvals.count());
if(await approvals.count()){ await approvals.last().click(); await page.waitForTimeout(2500); }
body=await page.locator('body').innerText();
log.lesson2After=body.slice(body.indexOf('درس SAMAR-TEST الثاني')-20,body.indexOf('درس SAMAR-TEST الثاني')+300);
console.log('lesson2After',log.lesson2After);
// course2 hidden initially
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2200);
if(!(await page.locator('body').innerText()).includes('دورة SAMAR-TEST الثانية')){
 await page.getByRole('button',{name:/إنشاء دورة جديدة/}).click(); await page.waitForTimeout(1000);
 await page.locator('input[placeholder*="أساسيات الكمي"]').fill('دورة SAMAR-TEST الثانية');
 const s=page.locator('select');
 await s.nth(0).selectOption({label:'مسار SAMAR-TEST المعدّل'}); await page.waitForTimeout(500);
 await s.nth(1).selectOption({label:'مادة SAMAR-TEST المعدّلة'}); await page.waitForTimeout(1200);
 const skill=page.locator('button,label').filter({hasText:'مهارة SAMAR-TEST'}).first();
 if(await skill.count()) await skill.click().catch(()=>{});
 // do NOT check إظهار
 await page.getByRole('button',{name:'حفظ كمسودة',exact:true}).click();
 await page.waitForTimeout(2600);
}
body=await page.locator('body').innerText();
log.course2Row=body.slice(body.indexOf('دورة SAMAR-TEST الثانية')-20,body.indexOf('دورة SAMAR-TEST الثانية')+400);
console.log('course2',log.course2Row);
await shot(page,'admin-course2-created');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('24-course2.json',log);
await browser.close();
