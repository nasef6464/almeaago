import {launch,newPage,dump,BASE,sleep,events} from './lib.mjs';
import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const browser=await launch();const {ctx,page}=await newPage(browser,'student');
await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await sleep(2000);
await page.locator('input[placeholder*="example.com"]').first().fill(part1.emails.stuB);
await page.locator('input[type=password]').first().fill('Almeaa@2026');
await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click({force:true});await sleep(3500);
await page.goto(BASE+'/assessment-assignments',{waitUntil:'domcontentloaded'});await sleep(4000);
let d=await dump(page);console.log('LIST',d.bodyStart.slice(-1600),d.buttons);
const card=page.getByText(/اختبار مدير مدرسة كاملة/).first();
console.log('card count',await card.count());
const startBtn=page.getByRole('button',{name:/ابدأ|استئناف|متابعة/}).first();
console.log('start buttons',await page.getByRole('button',{name:/ابدأ|استئناف|متابعة/}).count(),await page.getByRole('button',{name:/ابدأ|استئناف|متابعة/}).allTextContents());
await startBtn.click();await sleep(5000);
d=await dump(page);console.log('ATTEMPT',d.url,d.bodyStart.slice(-1800),d.buttons);
const out={listButtons:d.buttons,attemptUrl:d.url,attemptBody:d.bodyStart};
// choose an option (second radio/label)
const radios=page.locator('input[type=radio]:visible');console.log('radios',await radios.count());
await page.getByRole('button',{name:/^ب/}).first().click().catch(e=>console.log('option err',e.message));await sleep(2500);
d=await dump(page);console.log('AFTER ANSWER',d.bodyStart.slice(-1200));
// leave and resume via list
await page.goto(BASE+'/assessment-assignments',{waitUntil:'domcontentloaded'});await sleep(4000);
d=await dump(page);console.log('LIST2',d.bodyStart.slice(-1400),await page.getByRole('button',{name:/ابدأ|استئناف|متابعة/}).allTextContents());
await page.getByRole('button',{name:/ابدأ|استئناف|متابعة/}).first().click();await sleep(5000);
d=await dump(page);console.log('RESUMED',d.url,d.bodyStart.slice(-1500));
// answer remaining / submit: click next if present then submit/finish
for(let i=0;i<4;i++){
 const submit=page.getByRole('button',{name:/تسليم|إنهاء|إرسال/}).first();
 if(await submit.count() && await submit.isEnabled().catch(()=>false)){console.log('submit btn',await submit.textContent());await submit.click();await sleep(2500);break;}
 const next=page.getByRole('button',{name:/التالي/}).first();
 if(await next.count()){await next.click();await sleep(2000);
  const r=page.locator('input[type=radio]:visible');if(await r.count()>1)await r.nth(1).check({force:true}).catch(()=>{});await sleep(1500);
 } else break;
}
d=await dump(page);console.log('AFTER SUBMIT CLICK',d.url,d.bodyStart.slice(-1600),d.buttons);
// confirm dialog
const confirm=page.getByRole('button',{name:/تأكيد|نعم|تسليم/}).last();
if(await confirm.count()){console.log('confirm',await confirm.textContent());await confirm.click().catch(()=>{});await sleep(5000);}
d=await dump(page);console.log('FINAL',d.url,d.bodyStart.slice(-1800));
out.final={url:d.url,body:d.bodyStart,buttons:d.buttons};out.events=events.filter(e=>e.type==='http');
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-ui-student.json',JSON.stringify(out,null,2));
await browser.close();
