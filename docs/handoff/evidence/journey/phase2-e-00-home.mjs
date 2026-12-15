import {launch,newPage,dump,shot,save,events,BASE} from './lib.mjs';
const b=await launch(); const {page}=await newPage(b,'e-home');
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(4000);
let d=await dump(page); console.log(JSON.stringify({url:d.url,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart.slice(0,1200)},null,1));
await shot(page,'phase2-e-00-home');
const btn=page.getByRole('button',{name:/تسجيل الدخول/}).first();
console.log('login btn count',await btn.count());
if(await btn.count()){await btn.click();await page.waitForTimeout(2500);d=await dump(page);console.log(JSON.stringify({buttons:d.buttons.slice(-20),inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-1000)},null,1));await shot(page,'phase2-e-00-login');}
save('phase2-e-00.json',{d,events:events.filter(e=>e.type!=='reqfailed')});
await b.close();
