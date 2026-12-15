import {launch,newPage,dump,BASE,sleep,events} from './lib.mjs';
import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const browser=await launch();const {ctx,page}=await newPage(browser,'supervisor');
await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await sleep(2000);
await page.locator('input[placeholder*="example.com"]').first().fill(part1.emails.supervisor);
await page.locator('input[type=password]').first().fill('Almeaa@2026');
await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click({force:true});await sleep(3500);
await page.goto(BASE+'/supervisor-dashboard?tab=tests',{waitUntil:'domcontentloaded'});await sleep(3500);
await page.getByRole('button',{name:/إنشاء اختبار جديد/}).first().click();await sleep(1500);
await page.getByRole('button',{name:/إنشاء بالمواصفات/}).first().click();await sleep(3500);
let d=await dump(page);console.log('STEP2',JSON.stringify({headings:d.headings,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart.slice(-2500)},null,2));
// fill title: last text input likely compose title
const title=`اختبار موجه مشرف ${part1.stamp}`;
const textInputs=page.locator('input[type=text]:visible');
console.log('text inputs',await textInputs.count());
for(let i=0;i<await textInputs.count();i++) console.log(i,await textInputs.nth(i).getAttribute('placeholder'));
await textInputs.last().fill(title);
// selects: choose path qudrat and subject quant by value in modal selects (last ones)
const selects=page.locator('select:visible');console.log('selects',await selects.count());
for(let i=0;i<await selects.count();i++){const opts=await selects.nth(i).locator('option').allTextContents();console.log(i,opts.slice(0,12));}
await selects.nth(7).selectOption(part1.ids.path).catch(e=>console.log('path select err',e.message));
await sleep(1500);
d=await dump(page);console.log('AFTER PATH inputs',JSON.stringify(d.inputs.slice(-8)),'body tail',d.bodyStart.slice(-1800));
await selects.nth(8).selectOption(part1.ids.subject); await sleep(2500);
await selects.nth(9).selectOption(part1.ids.classA); await sleep(500);
d=await dump(page);console.log('BEFORE SUBMIT',d.bodyStart.slice(-900));
await page.getByRole('button',{name:/اعتماد ونشر الاختبار بالمدرسة/}).click();await sleep(5000);
d=await dump(page);console.log('AFTER SUBMIT',d.bodyStart.slice(-1600));console.log('EVENTS',JSON.stringify(events.slice(-20)));
await browser.close();
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-ui-supervisor-create.json',JSON.stringify({title,events},null,2));
