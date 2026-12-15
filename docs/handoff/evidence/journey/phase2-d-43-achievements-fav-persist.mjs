import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-ach');
const out={};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
await page.goto(BASE+'/achievements',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4500);
let body=await bodyText(page); out.achievements={url:page.url(),body:body.slice(0,4500),buttons:(await dump(page)).buttons.slice(0,50)};
await dshot(page,'phase2-d-43-achievements');
console.log('ACH',page.url(),'\n',body.slice(0,3500));
// course favorite persistence in fresh context handled by new login here (same ctx, reload course page via nav)
await page.locator('a').filter({hasText:'مسار SAMAR-TEST المعدّل'}).first().click(); await page.waitForTimeout(3500);
await clickText(page,/مادة SAMAR-TEST/,false,3000);
await page.locator('button').filter({hasText:/^الدورات$/}).first().click(); await page.waitForTimeout(3000);
await clickText(page,/^معاينة$/,false,3500);
body=await bodyText(page); out.courseFavPersist={buttons:(await dump(page)).buttons.slice(0,40),hasFav:body.includes('في المفضلة')};
await dshot(page,'phase2-d-43-course-fav-persist');
console.log('COURSE FAV PERSIST',out.courseFavPersist.hasFav,(await dump(page)).buttons.join(' | '));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-43-achievements-fav-persist.json',{out,events});
await browser.close();
