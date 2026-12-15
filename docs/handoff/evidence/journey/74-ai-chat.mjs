import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-ai-chat');
const log={calls:[]};
page.on('response',async r=>{ if(r.url().includes('/api/v1/ai/')){ let b=''; try{b=(await r.text()).slice(0,500);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.waitForTimeout(1800);
const openBtn=page.locator('button').filter({hasText:/المساعد الذكي/}).last();
console.log('assistant buttons',JSON.stringify((await dump(page)).buttons));
if(await openBtn.count()){ await openBtn.click(); await page.waitForTimeout(2500); }
let d=await dump(page);
log.chatOpen={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-2500)};
console.log('chat inputs',JSON.stringify(d.inputs));
console.log('chat tail',log.chatOpen.tail);
await shot(page,'student-ai-chat-open');
const input=page.locator('textarea:visible,input[type=text]:visible').last();
if(await input.count()){
  await input.fill('كيف أذاكر مادة SAMAR-TEST؟');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(7000);
  const body=await page.locator('body').innerText();
  log.afterSend=body.slice(-2500);
  console.log('afterSend',log.afterSend);
  await shot(page,'student-ai-chat-reply');
}
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('74-ai-chat.json',log);
await browser.close();
