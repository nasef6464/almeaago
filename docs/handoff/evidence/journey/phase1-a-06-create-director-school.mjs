import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const PW='Almeaa@2026';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
const out={};
// 1 create LC1 director user
await clickText(page,/إدارة المستخدمين/); await page.waitForTimeout(2000);
await clickText(page,'إضافة مستخدم جديد');
await page.locator('input[placeholder*="محمد أحمد"]').fill('مدير مدرسة LC1 التجريبي');
await page.locator('input[placeholder="<redacted-email>"]').fill('<redacted-email>');
await page.locator('input[type=password]').fill(PW);
// role select is last select
const sels=page.locator('select'); await sels.nth(await sels.count()-1).selectOption({label:'مدير مدرسة'});
await shot(page,'phase1-a-06-director-form');
console.log('create director',await clickText(page,'إنشاء المستخدم')); await page.waitForTimeout(2500);
let d=await dump(page); await shot(page,'phase1-a-06-director-created');
out.directorCreated={body:d.bodyStart.slice(0,2500),hasLC1:d.bodyStart.includes('<redacted-email>')};
console.log('director in list?',out.directorCreated.hasLC1, d.bodyStart.slice(0,300));
// 2 create LC1 school
await clickText(page,/تشغيل المدارس/); await page.waitForTimeout(2000);
await clickText(page,'إضافة مدرسة جديدة');
await page.locator('input[placeholder*="دار العلوم"]').fill('مدرسة LC1 التجريبية');
await page.locator('input[placeholder*="SCH-DAR"]').fill('SCH-LC1-01');
// stage/city: inputs without placeholder inside modal - fill by evaluating labels
await page.evaluate(()=>{
  const labels=[...document.querySelectorAll('label')];
  for(const lab of labels){
    const inp=lab.parentElement?.querySelector('input');
    if(!inp) continue;
    if(lab.innerText.includes('المرحلة')){inp.focus();document.execCommand('selectAll',false,null);document.execCommand('insertText',false,'ثانوي');inp.dispatchEvent(new Event('input',{bubbles:true}));}
    if(lab.innerText.includes('المدينة')){inp.focus();document.execCommand('selectAll',false,null);document.execCommand('insertText',false,'الرياض');inp.dispatchEvent(new Event('input',{bubbles:true}));}
  }
});
await shot(page,'phase1-a-06-school-step1');
console.log('next2',await clickText(page,'التالي')); await page.waitForTimeout(1000);
// choose VIP package
console.log('vip',await clickText(page,/باقة المدرسة الذكية VIP/)); await page.waitForTimeout(800);
d=await dump(page); await shot(page,'phase1-a-06-school-step2-vip');
const checked=await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].map(c=>c.checked));
out.vipChecked=checked; console.log('modules checked',JSON.stringify(checked));
console.log('next3',await clickText(page,'التالي')); await page.waitForTimeout(1000);
// director select: options?
d=await dump(page); console.log('STEP3 INPUTS',JSON.stringify(d.inputs));
const dirSel=page.locator('select').last();
const opts=await dirSel.locator('option').allInnerTexts(); console.log('director opts',JSON.stringify(opts)); out.directorOpts=opts;
const lc1opt=opts.find(o=>o.includes('lc1-director'));
if(lc1opt){ await dirSel.selectOption({label:lc1opt}); console.log('selected lc1 director'); }
else console.log('LC1 director NOT in options');
await shot(page,'phase1-a-06-school-step3-director');
console.log('next4',await clickText(page,'التالي')); await page.waitForTimeout(1000);
d=await dump(page); await shot(page,'phase1-a-06-school-step4-classes');
console.log('STEP4 body tail',d.bodyStart.slice(d.bodyStart.indexOf('إضافة مدرسة جديدة للشراكات')));
// leave classes empty to test director creation later
console.log('submit',await clickText(page,'إنشاء المدرسة وتجهيز مساحة العمل')); await page.waitForTimeout(4000);
d=await dump(page); await shot(page,'phase1-a-06-school-created');
out.afterCreate={url:d.url,body:d.bodyStart,buttons:d.buttons};
console.log('AFTER URL',d.url); console.log('AFTER BODY',d.bodyStart.slice(600,3000)); console.log('BTNS',d.buttons.join(' | '));
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-06-create-director-school.json',{out,events});
await browser.close();
