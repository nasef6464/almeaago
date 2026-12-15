import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-reflect');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={tabs:{}};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.locator('a').filter({hasText:'مسار القدرات العامة'}).first().click(); await page.waitForTimeout(3500);
let body=await bodyText(page); out.category={url:page.url(),body:body.slice(0,3500)};
await dshot(page,'phase2-d-36-qudrat-category');
console.log('CATEGORY',page.url(),'\n',body.slice(0,2400));
console.log('subject click',await clickText(page,/^الكمي$/,false,3500));
body=await bodyText(page); out.subject={url:page.url(),body:body.slice(0,3500)};
console.log('SUBJECT',page.url(),'\n',body.slice(0,2400));
for(const tab of ['الدورات','التأسيس','التدريب','الاختبارات','المكتبة']){
  const btn=page.locator('button').filter({hasText:new RegExp('^'+tab+'$')}).first();
  if(await btn.count()){ await btn.click(); await page.waitForTimeout(3200); }
  const b=await bodyText(page); const idx=b.indexOf('حالة الوصول');
  out.tabs[tab]=(idx>=0?b.slice(idx):b.slice(-2500)).slice(0,2600);
  console.log('TAB',tab,'hasLesson',b.includes('درس P2'),'hasExam',b.includes('اختبار P2'));
  console.log(out.tabs[tab].slice(0,1400));
  await dshot(page,'phase2-d-36-qudrat-'+tab);
}
out.calls=calls;
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-36-student-p2-reflect.json',{out,events});
await browser.close();
