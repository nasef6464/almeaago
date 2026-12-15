import {launch,newPage,dump,BASE,sleep,events} from './lib.mjs';
import fs from 'node:fs';
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const browser=await launch();
async function loginUi(page,email){await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await sleep(2000);await page.locator('input[placeholder*="example.com"]').first().fill(email);await page.locator('input[type=password]').first().fill('Almeaa@2026');await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click({force:true});await sleep(3500);}
const out={};
for(const role of ['supervisor','teacher','director']){
 const {ctx,page}=await newPage(browser,role);
 await loginUi(page,part1.emails[role]);
 const route=role==='supervisor'?'/supervisor-dashboard?tab=tests':role==='teacher'?'/school-teacher-dashboard?tab=assessments':'/school-director-dashboard';
 await page.goto(BASE+route,{waitUntil:'domcontentloaded'});await sleep(3500);
 if(role==='director'){
  const btn=page.getByRole('button',{name:/عرض الاختبارات/}).first();
  if(await btn.count()){await btn.click();await sleep(3000);}
 }
 let d=await dump(page); out[role]={before:{url:d.url,headings:d.headings,buttons:d.buttons,body:d.bodyStart}};
 console.log(role,'before',d.url,d.buttons.filter(b=>/اختبار|إنشاء/.test(b)).join(' | '));
 const create=page.getByRole('button',{name:/إنشاء اختبار/}).first();
 if(await create.count()){
  await create.click();await sleep(3000);
  d=await dump(page);out[role].modal={headings:d.headings,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart};
  console.log(role,'modal',d.headings.join('/'),'inputs',JSON.stringify(d.inputs).slice(0,1200));
  console.log(role,'modal body',d.bodyStart.slice(0,1200));
 }
 await ctx.close();
}
out.events=events;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-ui-create.json',JSON.stringify(out,null,2));
await browser.close();
