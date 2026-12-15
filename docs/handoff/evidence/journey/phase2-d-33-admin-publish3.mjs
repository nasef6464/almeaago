import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-publish3');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,500)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={actions:[]};
async function openP2(){
  await page.locator('a[href="/admin-dashboard/assessments"]').first().click(); await page.waitForTimeout(4000);
  let sels=page.locator('select:visible');
  for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المسارات')) await sels.nth(i).selectOption({label:'مسار القدرات العامة'}); }
  await page.waitForTimeout(1200);
  sels=page.locator('select:visible');
  for(let i=0;i<await sels.count();i++){ const opts=await sels.nth(i).evaluate(e=>[...e.options].map(o=>o.text)); if(opts.includes('كل المواد')){ await sels.nth(i).selectOption({label:'الكمي'}); break; } }
  await page.waitForTimeout(4000);
  console.log('open',await clickText(page,/فتح \/ تعديل/,false,4000));
  console.log('btns',(await dump(page)).buttons.slice(0,14).join(' | '));
}
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await openP2();
for(const label of ['إرسال للمراجعة','اعتماد']){
  const btn=page.locator('button').filter({hasText:new RegExp('^'+label+'$')}).first();
  console.log(label,'count',await btn.count());
  if(await btn.count()){ await btn.click(); await page.waitForTimeout(4000); out.actions.push(label); console.log('did',label,'url',page.url()); }
  // after approve returns to list; reopen for publish
  if(label==='اعتماد') await openP2();
}
const pub=page.getByRole('button',{name:'نشر الاختبار',exact:true}).first();
console.log('publish exact count',await pub.count());
if(await pub.count()){ await pub.click(); await page.waitForTimeout(5000); out.actions.push('نشر الاختبار'); }
let body=await bodyText(page); out.after=body.slice(-4000); await dshot(page,'phase2-d-33-admin-exam-published');
console.log('AFTER\n',body.slice(-3000));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-33-admin-publish3.json',{out,events});
await browser.close();
