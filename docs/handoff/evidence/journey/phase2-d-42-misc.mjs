import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const out={};
// parent bell
{
  const {ctx,page}=await litePage(browser,'parent-bell');
  await login(page,'<redacted-email>'); await page.waitForTimeout(2500);
  const d=await dump(page); console.log('parent header btns',d.buttons.slice(0,12).join(' | '));
  // notification button: aria-label contains إشعار or text is count
  const bell=page.locator('button[aria-label*="إشعار"],button[aria-label*="notification" i]').first();
  console.log('bell aria',await bell.count());
  if(await bell.count()){ await bell.click(); await page.waitForTimeout(3000); }
  else {
    const btns=page.locator('header button,button').filter({hasText:/^\d+$/});
    console.log('count btns',await btns.count(),await btns.allInnerTexts().catch(()=>[]));
    if(await btns.count()>1){ await btns.nth(1).click(); await page.waitForTimeout(3000); }
  }
  const body=await bodyText(page); out.parentBell=body.slice(0,3500); await dshot(page,'phase2-d-42-parent-bell');
  console.log('PARENT BELL\n',body.slice(0,2800));
  await ctx.close();
}
// student achievements + flashcards + course favorite
{
  const {ctx,page}=await litePage(browser,'p2-misc');
  const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,350)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
  await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
  console.log('account',await clickText(page,/حسابي/,false,2000));
  let d=await dump(page); console.log('menu',d.links.map(l=>l.t+'->'+l.href).join(' | '));
  console.log('achievements',await clickText(page,/أوسمتي وإنجازاتي/,false,4000));
  let body=await bodyText(page); out.achievements={url:page.url(),body:body.slice(0,4000),buttons:(await dump(page)).buttons.slice(0,50)};
  await dshot(page,'phase2-d-42-achievements');
  console.log('ACHIEVEMENTS',page.url(),'\n',body.slice(0,3200));
  // flashcards flip + rate
  await page.goto(BASE+'/dashboard?tab=flashcards',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
  body=await bodyText(page); out.flashBefore=body.slice(-2000);
  console.log('FLASH BEFORE\n',body.slice(-1400));
  console.log('flip',await clickText(page,/انقر للقلب|سؤال SAMAR-TEST الأول/,false,2500));
  body=await bodyText(page); out.flashFlipped=body.slice(-2500); await dshot(page,'phase2-d-42-flash-flipped');
  console.log('FLASH FLIPPED\n',body.slice(-1800));
  console.log('know it',await clickText(page,/أعرفها تماماً/,false,3500));
  body=await bodyText(page); out.flashAfter=body.slice(-2500); await dshot(page,'phase2-d-42-flash-after');
  console.log('FLASH AFTER\n',body.slice(-1800));
  // course favorite
  await page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first().click(); await page.waitForTimeout(3500);
  await clickText(page,/مادة SAMAR-TEST/,false,3000);
  await page.locator('button').filter({hasText:/^الدورات$/}).first().click(); await page.waitForTimeout(3000);
  console.log('preview',await clickText(page,/^معاينة$/,false,3500));
  console.log('fav course',await clickText(page,/^المفضلة$/,true,3500));
  body=await bodyText(page); out.courseFav={url:page.url(),body:body.slice(0,2500),buttons:(await dump(page)).buttons.slice(0,40)};
  await dshot(page,'phase2-d-42-course-fav');
  console.log('COURSE FAV btns',(await dump(page)).buttons.join(' | '));
  out.calls=calls; console.log('CALLS',JSON.stringify(calls,null,1));
  await ctx.close();
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-42-misc.json',{out,events});
await browser.close();
