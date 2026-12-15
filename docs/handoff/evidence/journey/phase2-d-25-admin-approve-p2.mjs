import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'admin-approve-p2');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.locator('a[href="/admin-dashboard/questions"]').first().click(); await page.waitForTimeout(4000);
let body=await bodyText(page); out.qListHasP2=body.includes('P2-Q1');
console.log('q list has P2',out.qListHasP2);
await dshot(page,'phase2-d-25-admin-questions');
// row-scoped approve
const row=page.locator('tr').filter({hasText:'P2-Q1'}).first();
console.log('row count',await row.count(), await row.count()? (await row.innerText()).slice(0,300):'');
let approveBtn=row.locator('button').filter({hasText:/^اعتماد$/}).first();
console.log('row approve btn',await approveBtn.count());
if(!(await approveBtn.count())){
  const detail=row.locator('button').filter({hasText:/فتح وتفاصيل/}).first();
  if(await detail.count()){ await detail.click(); await page.waitForTimeout(3000); }
  body=await bodyText(page); console.log('DETAIL tail\n',body.slice(-1800));
  console.log('btns',(await dump(page)).buttons.join(' | '));
  approveBtn=page.locator('button').filter({hasText:/^اعتماد$|اعتماد السؤال/}).first();
  console.log('detail approve btn',await approveBtn.count());
}
if(await approveBtn.count()){ await approveBtn.click(); await page.waitForTimeout(3500); }
body=await bodyText(page); out.afterQApprove=body.slice(-3000); await dshot(page,'phase2-d-25-admin-q-approved');
console.log('AFTER Q APPROVE tail\n',body.slice(-2000));
step('q-approve-call',calls.some(c=>c.url.includes('/questions/')&&c.s<300),JSON.stringify(calls));
// content approval for lesson
await page.goto(BASE+'/admin-dashboard/content',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
console.log('review tab',await clickText(page,/^اعتماد المحتوى$/,true,4000));
body=await bodyText(page); out.reviewTab=body.slice(-4000); await dshot(page,'phase2-d-25-admin-review-tab');
console.log('REVIEW TAB\n',body.slice(-3000));
console.log('btns',(await dump(page)).buttons.join(' | '));
const lrow=page.locator('tr,div').filter({hasText:'درس P2 فيديو من المدرب'}).last();
console.log('lesson row-ish count',await page.locator('tr').filter({hasText:'درس P2'}).count());
const lApprove=page.locator('tr').filter({hasText:'درس P2'}).first().locator('button').filter({hasText:/اعتماد/}).first();
console.log('lesson approve btn',await lApprove.count());
if(await lApprove.count()){ await lApprove.click(); await page.waitForTimeout(3500); }
body=await bodyText(page); out.afterLessonApprove=body.slice(-3500); await dshot(page,'phase2-d-25-admin-lesson-approved');
console.log('AFTER LESSON APPROVE\n',body.slice(-2600));
out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-25-admin-approve-p2.json',{out,events});
await browser.close();
