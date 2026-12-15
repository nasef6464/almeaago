import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-ai-chat2');
const log={calls:[]};
page.on('response',async r=>{ if(r.url().includes('/api/v1/ai/')){ let b=''; try{b=(await r.text()).slice(0,600);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.waitForTimeout(1200);
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'});
await page.waitForTimeout(2800);
const openBtn=page.getByRole('button',{name:/فتح المساعد الذكي/}).first();
console.log('open count',await openBtn.count());
if(await openBtn.count()){ await openBtn.click(); await page.waitForTimeout(2800); }
let d=await dump(page);
log.open={buttons:d.buttons.slice(-25),inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-3000)};
console.log('inputs',JSON.stringify(d.inputs));
console.log('tail',log.open.tail);
await shot(page,'ai-chat-widget');
const input=page.getByLabel('سؤالك');
if(await input.count()){
  await input.fill('كيف أذاكر مادة SAMAR-TEST؟');
  const send=page.locator('button').filter({hasText:/إرسال|اسأل/}).last();
  if(await send.count()) await send.click(); else await page.keyboard.press('Enter');
  await page.waitForTimeout(8000);
  const body=await page.locator('body').innerText();
  log.after=body.slice(-3000);
  console.log('after',log.after);
  await shot(page,'ai-chat-reply');
}
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('75-ai-chat2.json',log);
await browser.close();
