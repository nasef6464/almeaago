import {launch,newPage,loginE,dump,shot,save,events,BASE,body,nav,closeModal,tracker,lighten,step} from './phase2-e-lib.mjs';
const browser=await launch(); const {page}=await newPage(browser,'e-q-rest');
const log={steps:[],calls:[]}; tracker(page,log); await lighten(page);
const flush=()=>{log.events=events.filter(e=>e.type!=='reqfailed');save('phase2-e-04d.json',log);};
async function createQ({code,type,text,options,correctIdx,image}){
 if((await body(page)).includes(code)) return 'exists';
 await page.getByRole('button',{name:'سؤال جديد',exact:true}).click(); await page.waitForTimeout(1600);
 await page.getByLabel('كود السؤال الجديد').fill(code);
 await page.getByLabel('نوع السؤال الجديد').selectOption({label:type}); await page.waitForTimeout(600);
 await page.getByLabel('مسار السؤال الجديد').selectOption({label:'مسار P3 SAMAR-TEST'}); await page.waitForTimeout(600);
 await page.getByLabel('مادة السؤال الجديد').selectOption({label:'مادة P3 SAMAR-TEST'}); await page.waitForTimeout(900);
 await page.getByLabel('المهارة الرئيسية للسؤال').selectOption({label:'مهارة P3 SAMAR-TEST'}).catch(()=>{});
 await page.getByLabel('نص السؤال الجديد').fill(text);
 if(options) for(let i=0;i<options.length;i++){ const o=page.getByLabel('نص الخيار '+(i+1)); if(await o.count()) await o.fill(options[i]).catch(()=>{}); }
 if(correctIdx!=null){ const r=page.getByLabel('الإجابة الصحيحة '+(correctIdx+1)); if(await r.count()) await r.check().catch(async()=>await r.click().catch(()=>{})); }
 const expl=page.getByLabel('شرح السؤال الجديد');
 if(await expl.count()) await expl.fill('شرح P3: الإجابة الصحيحة موضحة هنا.').catch(()=>{});
 if(image){
   const alt=page.getByLabel('وصف صورة السؤال');
   if(await alt.count()) await alt.fill('صورة P3 تجريبية').catch(()=>{});
   const f=page.getByLabel('ملف صورة السؤال');
   await f.setInputFiles('/home/hatch/workspace/tools/almeaa-stack/journey/phase2-e-p3-test.png');
   const up=page.getByRole('button',{name:/رفع وتحقق/}).first();
   if(await up.count()){ await up.click().catch(()=>{}); }
   for(let i=0;i<10;i++){ await page.waitForTimeout(2000);
     const en=await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).isEnabled().catch(()=>false);
     log[code+' saveEnabledAfter'+((i+1)*2)+'s']=en;
     if(en) break;
   }
   const b=await body(page);
   const idx=b.indexOf('صورة السؤال');
   log[code+' imageArea']=b.slice(Math.max(0,idx-200),idx+600);
   console.log(code,'imageArea',log[code+' imageArea']);
   await shot(page,'phase2-e-04-'+code+'-image'); flush();
   const en=await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).isEnabled().catch(()=>false);
   if(!en){ await closeModal(page); await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200);
     return createQ({code,type,text,options,correctIdx,image:false}).then(r=>'image-blocked-then-'+r); }
 }
 await shot(page,'phase2-e-04-'+code);
 await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click(); await page.waitForTimeout(3400);
 await page.reload({waitUntil:'domcontentloaded'}); await page.waitForTimeout(3200);
 await closeModal(page);
 return (await body(page)).includes(code)?'created':'not-visible';
}
try{
 await loginE(page,'<redacted-email>');
 await nav(page,'/admin-dashboard/questions',3400);
 const qs=[
  {code:'P3-Q7',type:'اختيار من متعدد',text:'سؤال P3 السابع بالصورة: ما ناتج 9 - 3؟',options:['5','6','7','8'],correctIdx:1,image:true},
  {code:'P3-Q5',type:'مقالي',text:'سؤال P3 الخامس المقالي: اشرح فائدة التدريب اليومي.'},
  {code:'P3-Q6',type:'اختيار من متعدد',text:'سؤال P3 السادس للرفض: ما ناتج 1 + 1؟',options:['1','2','3','4'],correctIdx:1},
 ];
 for(const q of qs){ const r=await createQ(q); step(log,'q-create-'+q.code,r.includes('created')||r==='exists',r); flush(); }
}catch(e){ log.error=String(e).slice(0,700); console.log('ERR',log.error); flush(); }
await browser.close();
