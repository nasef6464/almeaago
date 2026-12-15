import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-qcreate');
const log={calls:[],created:[]};
page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){ let b=''; try{b=(await r.text()).slice(0,200);}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b}); } });
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(2600);

async function createQuestion({code,type,text,options,correctIdx}){
  await page.getByRole('button',{name:'سؤال جديد',exact:true}).click();
  await page.waitForTimeout(1400);
  await page.getByLabel('كود السؤال الجديد').fill(code);
  await page.getByLabel('نوع السؤال الجديد').selectOption({label:type});
  await page.waitForTimeout(600);
  await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار SAMAR-TEST المعدّل'});
  await page.waitForTimeout(600);
  await page.getByLabel('مادة السؤال الجديد').selectOption({label:'مادة SAMAR-TEST المعدّلة'});
  await page.waitForTimeout(800);
  const skillSel=page.getByLabel('المهارة الرئيسية للسؤال');
  if(await skillSel.count()) await skillSel.selectOption({label:'مهارة SAMAR-TEST'}).catch(()=>{});
  await page.getByLabel('نص السؤال الجديد').fill(text);
  if(options){
    for(let i=0;i<options.length;i++){
      const opt=page.getByLabel('نص الخيار '+(i+1));
      if(await opt.count()) await opt.fill(options[i]);
    }
    const radio=page.getByLabel('الإجابة الصحيحة '+(correctIdx+1));
    if(await radio.count()) await radio.check().catch(async()=>{ await radio.click().catch(()=>{}); });
  }
  const expl=page.getByLabel('شرح السؤال الجديد');
  if(await expl.count()) await expl.fill('شرح SAMAR-TEST: الإجابة الصحيحة موضحة هنا.').catch(()=>{});
  await shot(page,'admin-q-'+code);
  await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click();
  await page.waitForTimeout(2800);
  const body=await page.locator('body').innerText();
  const ok=body.includes(text.slice(0,30))||body.includes(code);
  log.created.push({code,type,visibleInList:ok});
  console.log(code,type,'visible',ok);
  await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(2600);
  await page.keyboard.press('Escape').catch(()=>{});
  await page.waitForTimeout(600);
  const close=page.getByRole('button',{name:/إغلاق إنشاء السؤال/});
  if(await close.count()){ await close.first().click({timeout:5000}).catch(()=>{}); await page.waitForTimeout(1000); }
}

const existing=(await page.locator('body').innerText());
if(!existing.includes('SAMAR-Q1')) await createQuestion({code:'SAMAR-Q1',type:'اختيار من متعدد',text:'سؤال SAMAR-TEST الأول: ما ناتج 2 + 3؟',options:['4','5','6','7'],correctIdx:1});
if(!(await page.locator('body').innerText()).includes('SAMAR-Q2')) await createQuestion({code:'SAMAR-Q2',type:'اختيار من متعدد',text:'سؤال SAMAR-TEST الثاني: ما ناتج 4 × 5؟',options:['9','15','20','25'],correctIdx:2});
if(!(await page.locator('body').innerText()).includes('SAMAR-Q3')) await createQuestion({code:'SAMAR-Q3',type:'اختيار من متعدد',text:'سؤال SAMAR-TEST الثالث: ما عاصمة السعودية؟',options:['جدة','الرياض','الدمام','مكة'],correctIdx:1});
if(!(await page.locator('body').innerText()).includes('SAMAR-Q4')) await createQuestion({code:'SAMAR-Q4',type:'صح / خطأ',text:'سؤال SAMAR-TEST الرابع: الماء يغلي عند 100 درجة مئوية عند سطح البحر.',options:['صح','خطأ'],correctIdx:0});
const body=await page.locator('body').innerText();
log.listTail=body.slice(body.indexOf('نص السؤال'),body.indexOf('نص السؤال')+2000);
console.log('list',log.listTail);
const d=await dump(page); log.buttons=d.buttons;
console.log('buttons',JSON.stringify(d.buttons));
await shot(page,'admin-questions-created');
console.log('calls',JSON.stringify(log.calls));
log.events=events.filter(e=>e.type!=='reqfailed');
save('33-questions.json',log);
await browser.close();
