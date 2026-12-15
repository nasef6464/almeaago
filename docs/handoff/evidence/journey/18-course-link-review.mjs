import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-course-link');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/content"]').first().click();
await page.waitForTimeout(2200);
await page.getByRole('button',{name:/تعديل \/ المنهج/}).first().click();
await page.waitForTimeout(2200);
let inputs=page.locator('input');
log.sectionNameValue=await inputs.nth(1).inputValue().catch(()=>null);
console.log('sectionNameValue',log.sectionNameValue);
let d=await dump(page);
log.builder={inputs:d.inputs,buttons:d.buttons,tail:(await page.locator('body').innerText()).slice(-1000)};
console.log('builder inputs',JSON.stringify(d.inputs));
// link lesson select
const sel=page.locator('select').first();
const opts=await sel.locator('option').allInnerTexts().catch(()=>[]);
console.log('lesson opts',JSON.stringify(opts));
log.lessonOpts=opts;
const target=opts.find(o=>o.includes('SAMAR-TEST'));
if(target){ await sel.selectOption({label:target}); await page.waitForTimeout(600);
  const freeLbl=page.locator('label').filter({hasText:'معاينة مجانية'}).first();
  if(await freeLbl.count()) await freeLbl.click().catch(()=>{});
  await page.getByRole('button',{name:'ربط الدرس',exact:true}).click();
  await page.waitForTimeout(2500);
}
let body=await page.locator('body').innerText();
log.afterLink={hasLesson:body.includes('درس SAMAR-TEST'),tail:body.slice(-1000)};
console.log('afterLink',JSON.stringify(log.afterLink));
await shot(page,'admin-course-lesson-linked');
// الأسعار والتجارة tab
const priceTab=page.getByRole('button',{name:/الأسعار والتجارة/}).first();
if(await priceTab.count()){ await priceTab.click(); await page.waitForTimeout(1800);
  d=await dump(page); log.pricing={inputs:d.inputs,buttons:d.buttons,tail:(await page.locator('body').innerText()).slice(-1800)};
  console.log('pricing tail',log.pricing.tail); await shot(page,'admin-course-pricing');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('18-course-link.json',log);
await browser.close();
