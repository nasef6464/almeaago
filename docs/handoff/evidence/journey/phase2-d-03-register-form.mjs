import {launch,dump,events,BASE,save,brief,evSummary,clickText,dshot} from './phase2-d-lib.mjs';
const browser=await launch();
const ctx=await browser.newContext({viewport:{width:1280,height:800},locale:'ar-EG'});
const page=await ctx.newPage();
page.on('response',r=>{if(r.status()>=400)events.push({type:'http',status:r.status(),method:r.request().method(),url:r.url()});});
page.on('pageerror',e=>events.push({type:'pageerror',text:String(e).slice(0,400)}));
await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2200);
console.log('login',await clickText(page,'تسجيل الدخول',true));
console.log('register',await clickText(page,/إنشاء حساب جديد/));
const d=await dump(page); await dshot(page,'phase2-d-03-register-form');
// modal text only: find dialog
const dlg=await page.evaluate(()=>{const els=[...document.querySelectorAll('[role=dialog],form')];return els.map(e=>e.innerText.slice(0,2000));});
console.log('DIALOGS',JSON.stringify(dlg,null,1));
console.log('INPUTS',JSON.stringify(d.inputs,null,1));
console.log('BTNS',d.buttons.slice(0,20).join(' | '));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-03-register-form.json',{d:brief(d),dlg,events});
await browser.close();
