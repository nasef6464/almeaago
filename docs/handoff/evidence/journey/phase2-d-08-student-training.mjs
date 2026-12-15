import {launch,newPage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const out={steps:[]};
const step=(n,ok,note)=>{out.steps.push({n,ok,note});console.log(n,ok,note||'');};
async function toSubject(page){
  await login(page,'<redacted-email>'); await page.waitForTimeout(1000);
  await page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first().click(); await page.waitForTimeout(2800);
  await clickText(page,/مادة SAMAR-TEST/,false,2800);
}
// training
{
  const {ctx,page}=await newPage(browser,'p2-training');
  const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')) calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')});});
  await toSubject(page);
  await page.locator('button').filter({hasText:/^التدريب$/}).first().click(); await page.waitForTimeout(2600);
  await dshot(page,'phase2-d-08-training-tab');
  console.log('train start',await clickText(page,/تدرب على هذه المهارة/,false,4000));
  let body=await bodyText(page);
  out.training={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons.slice(0,50)};
  await dshot(page,'phase2-d-08-training-session');
  console.log('TRAINING',page.url(),'\n',body.slice(0,2600));
  console.log('BTNS',(await dump(page)).buttons.join(' | '));
  // answer first option-like button if present: look for option texts
  out.trainingCalls=calls;
  await ctx.close();
}
// foundation
{
  const {ctx,page}=await newPage(browser,'p2-foundation');
  const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')) calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,'')});});
  await toSubject(page);
  await page.locator('button').filter({hasText:/^التأسيس$/}).first().click(); await page.waitForTimeout(2600);
  console.log('foundation start',await clickText(page,/ابدأ التأسيس/,false,4000));
  let body=await bodyText(page);
  out.foundation={url:page.url(),body:body.slice(0,3500),buttons:(await dump(page)).buttons.slice(0,50)};
  await dshot(page,'phase2-d-08-foundation-session');
  console.log('FOUNDATION',page.url(),'\n',body.slice(0,2600));
  console.log('BTNS',(await dump(page)).buttons.join(' | '));
  out.foundationCalls=calls;
  await ctx.close();
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-08-student-training.json',{out,events});
await browser.close();
