import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const out={};
{
  const {ctx,page}=await litePage(browser,'parent-actions');
  const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,450)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
  await login(page,'<redacted-email>'); await page.waitForTimeout(2000);
  console.log('whatsapp toggle',await clickText(page,/ملخصات واتساب الأسبوعية/,false,2500));
  let body=await bodyText(page); out.whatsapp=body.slice(body.indexOf('ملخصات واتساب'),body.indexOf('ملخصات واتساب')+600);
  console.log('WHATSAPP\n',out.whatsapp);
  console.log('request report',await clickText(page,'طلب التقرير',true,4000));
  body=await bodyText(page); out.reportReq={tail:body.slice(-2500),buttons:(await dump(page)).buttons.slice(0,40)};
  await dshot(page,'phase2-d-41-parent-report-req');
  console.log('REPORT REQ tail\n',body.slice(-1800));
  // bell: button with count 1 / الإشعارات
  const bell=page.locator('button').filter({hasText:/^1$|الإشعارات/}).first();
  console.log('bell',await bell.count());
  if(await bell.count()){ await bell.click(); await page.waitForTimeout(3000); }
  body=await bodyText(page); out.bell=body.slice(0,3500); await dshot(page,'phase2-d-41-parent-bell');
  console.log('BELL\n',body.slice(0,2600));
  out.calls1=calls; console.log('CALLS1',JSON.stringify(calls,null,1));
  await ctx.close();
}
// profile prefs
{
  const {ctx,page}=await litePage(browser,'parent-prefs');
  const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,450)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
  await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
  console.log('account',await clickText(page,/حسابي/,false,2000));
  let d=await dump(page); console.log('menu links',d.links.map(l=>l.t+'->'+l.href).join(' | '));
  console.log('profile',await clickText(page,/الملف الشخصي/,false,3500));
  let body=await bodyText(page); out.profile={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,50),inputs:(await dump(page)).inputs.slice(0,30)};
  await dshot(page,'phase2-d-41-parent-profile');
  console.log('PROFILE',page.url(),'\n',body.slice(0,3000));
  console.log('inputs',JSON.stringify(out.profile.inputs));
  // toggle first switch/checkbox related to notifications
  const switches=page.locator('button[role=switch]:visible,input[type=checkbox]:visible');
  console.log('switches',await switches.count());
  const swInfo=await page.evaluate(()=>[...document.querySelectorAll('button[role=switch],input[type=checkbox]')].filter(c=>c.offsetParent).map((c,i)=>({i,label:(c.closest('label')?.innerText||c.parentElement?.parentElement?.innerText||'').trim().slice(0,100),checked:c.checked??c.getAttribute('aria-checked')})));
  console.log('swInfo',JSON.stringify(swInfo)); out.swInfo=swInfo;
  if(await switches.count()){ await switches.first().click(); await page.waitForTimeout(1200); }
  console.log('save',await clickText(page,/حفظ التعديلات|حفظ/,false,3500));
  body=await bodyText(page); out.afterSave=body.slice(0,3000); await dshot(page,'phase2-d-41-parent-prefs-saved');
  console.log('AFTER SAVE\n',body.slice(0,2200));
  out.calls2=calls; console.log('CALLS2',JSON.stringify(calls,null,1));
  await ctx.close();
}
// relogin check prefs state
{
  const {ctx,page}=await litePage(browser,'parent-prefs-relogin');
  await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
  await page.goto(BASE+'/profile',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(3500);
  const swInfo=await page.evaluate(()=>[...document.querySelectorAll('button[role=switch],input[type=checkbox]')].filter(c=>c.offsetParent).map((c,i)=>({i,label:(c.closest('label')?.innerText||c.parentElement?.parentElement?.innerText||'').trim().slice(0,100),checked:c.checked??c.getAttribute('aria-checked')})));
  out.swInfoRelogin=swInfo; console.log('swInfo relogin',JSON.stringify(swInfo));
  await dshot(page,'phase2-d-41-parent-profile-relogin');
  await ctx.close();
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-41-parent-actions.json',{out,events});
await browser.close();
