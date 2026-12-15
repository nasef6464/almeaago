import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'coach-content');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,350)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1500);
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
const sels=page.locator('select:visible'); console.log('selects',await sels.count());
for(let i=0;i<await sels.count();i++) console.log(' sel',i,await sels.nth(i).evaluate(e=>({label:e.getAttribute('aria-label'),opts:[...e.options].map(o=>o.text)})));
// path select = one with كل المسارات, subject = كل المواد
for(let i=0;i<await sels.count();i++){
  const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'});
}
await page.waitForTimeout(1500);
const sels2=page.locator('select:visible');
for(let i=0;i<await sels2.count();i++){
  const opts=await sels2.nth(i).evaluate(e=>[...e.options].map(o=>o.text));
  if(opts.includes('الكمي')) { await sels2.nth(i).selectOption({label:'الكمي'}).catch(()=>{}); break; }
}
await page.waitForTimeout(4000);
let body=await bodyText(page); out.coursesScoped={body:body.slice(0,4500),buttons:(await dump(page)).buttons.slice(0,60)};
await dshot(page,'phase2-d-21-coach-courses-scoped');
console.log('COURSES SCOPED\n',body.slice(body.indexOf('إدارة المحتوى التعليمي\nإنشاء'),body.indexOf('إدارة المحتوى التعليمي\nإنشاء')+2600));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// lessons tab
console.log('lessons tab',await clickText(page,/^الدروس$/,true,4000));
body=await bodyText(page); out.lessons={body:body.slice(0,4500),buttons:(await dump(page)).buttons.slice(0,60),inputs:(await dump(page)).inputs.slice(0,30)};
await dshot(page,'phase2-d-21-coach-lessons');
console.log('LESSONS\n',body.slice(-3000));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
// library + approval tabs brief
for(const tab of ['المكتبة','اعتماد المحتوى']){
  console.log(tab,await clickText(page,new RegExp('^'+tab+'$'),true,4000));
  body=await bodyText(page); out[tab]={body:body.slice(-3500),buttons:(await dump(page)).buttons.slice(0,50)};
  await dshot(page,'phase2-d-21-coach-'+tab);
  console.log(tab,'\n',body.slice(-2200));
}
out.calls=calls; console.log('CALLS',JSON.stringify(calls));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-21-coach-content-explore.json',{out,events});
await browser.close();
