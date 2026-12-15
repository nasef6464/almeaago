import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-publish4');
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
const approve=page.getByRole('button',{name:/اعتماد/}).first();
console.log('approve count',await approve.count(),await approve.count()?await approve.innerText():'');
if(await approve.count()){ await approve.click(); await page.waitForTimeout(4500); out.actions.push('اعتماد'); }
console.log('after approve url',page.url(),'btns',(await dump(page)).buttons.slice(0,14).join(' | '));
if(!page.url().includes('assessments/') && (await dump(page)).buttons.some(b=>b.includes('فتح'))) await openP2();
const pub=page.getByRole('button',{name:'نشر الاختبار',exact:true}).first();
console.log('publish count',await pub.count());
if(await pub.count()){ await pub.click(); await page.waitForTimeout(5000); out.actions.push('نشر الاختبار'); }
let body=await bodyText(page); out.after=body.slice(-4000); await dshot(page,'phase2-d-34-admin-exam-published');
console.log('AFTER\n',body.slice(-2800));
console.log('BTNS',(await dump(page)).buttons.join(' | '));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-34-admin-publish4.json',{out,events});
await browser.close();
