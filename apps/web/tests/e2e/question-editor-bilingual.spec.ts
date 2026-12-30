import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-nafes',code:'NAFES',name:'نافس',description:'',sortOrder:3},{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1},{id:'path-2',code:'TAH',name:'التحصيلي',description:'',sortOrder:2}],
  subjects:[{id:'subject-nafes',pathId:'path-nafes',code:'MATH3M',name:'رياضيات ثالث متوسط',sortOrder:1},{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1},{id:'subject-chem',pathId:'path-2',code:'CHEM',name:'الكيمياء',sortOrder:1},{id:'subject-phy',pathId:'path-2',code:'PHY',name:'الفيزياء',sortOrder:2}],
  skills:[{id:'skill-nafes',subjectId:'subject-nafes',code:'NAF-NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1},{id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1}],
};
const summary={id:'question-1',questionCode:'Q-001',currentVersion:1,workflowStatus:'draft',ownerType:'platform',ownerId:'',pathId:'path-1',subjectId:'subject-1',assignedTeacherId:'',type:'mcq',difficulty:'medium',examType:'',source:'manual',year:null,hasImage:false,hasVideo:false,hasExplanation:false,mainSkillId:'skill-main',skillIds:['skill-main'],updatedAt:'2026-09-27T10:00:00Z'};
async function mockBase(page:Page){
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-qf6c'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:0,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[]}));
}
async function openDraft(page:Page){
  await mockBase(page);
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('مسار السؤال الجديد').selectOption('path-1');
  await page.getByLabel('مادة السؤال الجديد').selectOption('subject-1');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('skill-main');
  await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٣ + ٤؟');
  await page.getByLabel('نص الخيار 1').fill('٦');
  await page.getByLabel('نص الخيار 2').fill('٧');
  await page.getByLabel('نص الخيار 3').fill('٨');
  await page.getByLabel('نص الخيار 4').fill('٩');
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByLabel('شرح السؤال الجديد').fill('نجمع ٣ و٤ فنحصل على ٧.');
}
test.setTimeout(90000);

test('native question fields preserve Arabic and English input, cursor order and formula text', async ({page})=>{
  await openDraft(page);
  const preview = page.getByTestId('question-draft-preview');
  await page.getByRole('button',{name:'+ إضافة قطعة للسؤال',exact:true}).click();
  const passage = page.getByPlaceholder('أدخل نص القطعة أو المقال القرائي هنا...');
  await passage.fill('English passage');
  await expect(passage).toHaveCSS('direction','ltr');
  await passage.fill('قطعة باللغة العربية');
  await expect(passage).toHaveCSS('direction','rtl');
  const passageText='قطعة باللغة العربية English passage';
  await page.keyboard.insertText(' English passage');
  await expect(passage).toHaveValue(passageText);

  const fields = [
    [page.getByLabel('نص السؤال الجديد'),'ما ناتج','Compute x', ' $\\frac{٢}{٣}$'],
    [page.getByLabel('نص الخيار 1'),'القيمة','Answer A', ' $٢$'],
    [page.getByLabel('شرح السؤال الجديد'),'الشرح','Explanation', ' $٢+٣$'],
  ] as const;
  const expected:string[]=[];
  for(const [field, arabic, english, formula] of fields){
    // Real input events with Unicode from either keyboard layout. The browser
    // cannot simulate the Windows OS language-switching service.
    await field.fill('');
    await field.focus();
    await page.keyboard.insertText(english);
    await expect(field).toHaveCSS('direction','ltr');
    await field.fill('');
    await page.keyboard.insertText(arabic);
    await expect(field).toHaveCSS('direction','rtl');
    await page.keyboard.insertText(' '+english+formula);
    const initial=arabic+' '+english+formula;
    await expect(field).toHaveValue(initial);
    const position=arabic.length+1;
    await field.evaluate((element,index)=>(element as HTMLInputElement|HTMLTextAreaElement).setSelectionRange(index,index),position);
    await page.keyboard.insertText('English ');
    const mixed=initial.slice(0,position)+'English '+initial.slice(position);
    await expect(field).toHaveValue(mixed);
    expect(await field.evaluate(el=>(el as HTMLInputElement|HTMLTextAreaElement).selectionStart)).toBe(position+'English '.length);
    expected.push(mixed);
  }
  await expect(preview).toContainText('ما ناتج English Compute x');
  await expect(preview).toContainText('القيمة English Answer A');
  await expect(preview.locator('.almeaa-rtl-frac-num')).toHaveText('٢');
  await preview.getByRole('group',{name:'وضع المعاينة'}).getByRole('button',{name:/مراجع/}).click();
  await expect(preview).toContainText('الشرح English Explanation');

  let payload:any;
  await page.route('**/api/v1/questions/duplicate-stem-preflight',r=>json(r,{warnings:[]}));
  await page.route('**/api/v1/questions',r=>{
    if(r.request().method()!=='POST')return r.fallback();
    payload=r.request().postDataJSON();
    return json(r,{question:{...summary,version:{...payload.version,version:1},options:payload.version.options.map((o:unknown,index:number)=>({...o as object,index})),skillLinks:payload.version.skillLinks}},201);
  });
  await page.getByLabel('كود السؤال الجديد').fill('BIDI-NATIVE-001');
  await page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click();
  await expect.poll(()=>payload?.version.text).toBe(expected[0]);
  expect(payload.version.options[0].text).toBe(expected[1]);
  expect(payload.version.explanation).toBe(expected[2]);
  expect(payload.version.sourceMeta.passage).toBe(passageText);
});

test('import review free-text fields follow the language without changing the manifest', async ({page})=>{
  await mockBase(page);
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const manifest=page.getByLabel('عناصر الدفعة بصيغة JSON');
  await manifest.fill(JSON.stringify([{questionCode:'BIDI-IMPORT',version:{text:'سؤال',explanation:'شرح',options:[{text:'أ'},{text:'ب'}],correctOptionIndex:0,aiContext:{}}}]));
  await page.getByTestId('toggle-ai-context-0').click();
  const reviewer=page.getByTestId('question-import-item-review');
  for(const label of ['النص المقروء (aiContext.readableText)','وصف الرسم / الشكل (aiContext.visualDescription)','قراءة الصوت (aiContext.speechText)','الشرح المقترح في المسودة (غير معتمد أكاديميًا)','التلميح','استراتيجية الحل']){
    const field=reviewer.getByRole('textbox',{name:label,exact:true});
    await field.fill('');
    await page.keyboard.insertText('English text');
    await expect(field).toHaveCSS('direction','ltr');
    await field.fill('');
    await page.keyboard.insertText('عربي English text');
    await expect(field).toHaveCSS('direction','rtl');
    await expect(field).toHaveValue('عربي English text');
  }
  const version=JSON.parse(await manifest.inputValue())[0].version;
  expect(version.text).toBe('سؤال');
  for(const key of ['readableText','visualDescription','speechText']) expect(version.aiContext[key]).toBe('عربي English text');
  for(const key of ['explanation','hint','solvingStrategy']) expect(version[key]).toBe('عربي English text');
});

test('mixed language rich clipboard preserves explicit paragraph directions in preview', async({page})=>{
  await openDraft(page);
  const stem=page.getByLabel('نص السؤال الجديد');
  await stem.fill('');
  await stem.evaluate(el=>{
    const data=new DataTransfer();
    data.setData('text/html','<p dir="rtl" lang="ar">احسب <math><mfrac><mn>٢</mn><mn>٣</mn></mfrac></math></p><p dir="ltr" lang="en">Then choose the answer.</p>');
    data.setData('text/plain','احسب ٢/٣\nThen choose the answer.');
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  const value=await stem.inputValue();
  expect(value).toContain('<p dir="rtl" lang="ar">احسب');
  expect(value).toContain('$\\frac{٢}{٣}$');
  expect(value).toContain('<p dir="ltr" lang="en">Then choose the answer.</p>');
  const preview=page.getByTestId('question-draft-preview');
  await expect(preview.getByText('Then choose the answer.',{exact:true})).toHaveCSS('direction','ltr');
  await expect(preview.locator('p[lang="ar"]')).toHaveCSS('direction','rtl');
  await expect(preview.locator('.almeaa-rtl-frac-num')).toHaveText('٢');
});

test('binary authoring preserves populated extras until deliberately removed and saves the original two positions', async ({page}) => {
  await openDraft(page);
  let posts:any[]=[];
  await page.route('**/api/v1/questions/duplicate-stem-preflight',r=>json(r,{warnings:[]}));
  await page.route('**/api/v1/questions',r=>{
    if(r.request().method()!=='POST')return r.fallback();
    const payload=r.request().postDataJSON();posts.push(payload);
    return json(r,{question:{...summary,version:{...payload.version,version:1},options:payload.version.options.map((o:unknown,index:number)=>({...o as object,index})),skillLinks:payload.version.skillLinks}},201);
  });
  await page.getByLabel('كود السؤال الجديد').fill('TF-BINARY-SYNTHETIC');
  await page.getByLabel('الإجابة الصحيحة 3').check();
  await page.getByLabel('نوع السؤال الجديد').selectOption('true_false');
  await expect(page.getByLabel('نص الخيار 3')).toHaveValue('٨');
  await expect(page.getByLabel('نص الخيار 4')).toHaveValue('٩');
  await expect(page.getByLabel('الإجابة الصحيحة 3')).toBeDisabled();
  await expect(page.getByRole('alert').filter({hasText:'لن تُحذف البيانات تلقائيًا'})).toBeVisible();
  const save=page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true});
  if(await save.isEnabled())await save.click();
  expect(posts).toHaveLength(0);
  await page.getByLabel('نص الخيار 3').fill('');
  await page.getByLabel('نص الخيار 4').fill('');
  await expect(page.getByLabel('نص الخيار 3')).toHaveCount(0);
  await expect(page.getByLabel('نص الخيار 4')).toHaveCount(0);
  await page.getByLabel('نص السؤال الجديد').fill('٣ + ٤ = ٧');
  await page.getByLabel('نص الخيار 1').fill('صح');
  await page.getByLabel('نص الخيار 2').fill('خطأ');
  await page.getByLabel('الإجابة الصحيحة 1').check();
  const preview=page.getByTestId('question-draft-preview');
  await expect(preview.getByRole('list',{name:'خيارات السؤال'}).getByRole('listitem')).toHaveCount(2);
  await save.click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0].version).toMatchObject({type:'true_false',correctOptionIndex:0,options:[{text:'صح',assetId:''},{text:'خطأ',assetId:''}]});
});

test('ambiguous LTR numeric argument warns before authoring but a confirmed draft retains exact source', async ({page}) => {
  await openDraft(page);
  const stem=page.getByLabel('نص السؤال الجديد');
  await stem.fill('');
  await page.getByRole('button',{name:'إدراج معادلة في نص السؤال',exact:true}).click();
  const composer=page.getByRole('dialog',{name:'محرر المعادلات البصري'});
  await composer.getByLabel('اتجاه هذه المعادلة').selectOption('ltr');
  await composer.getByRole('button',{name:'صيغة LaTeX',exact:true}).click();
  await composer.getByLabel('صيغة LaTeX').fill('\\sqrt[3]12');
  await expect(composer.getByRole('status')).toContainText('ضع الأقواس المعقوفة لتحديد المقصود');
  const insert=composer.getByRole('button',{name:'إدراج المعادلة',exact:true});
  await expect(insert).toBeDisabled();
  await composer.getByLabel('صيغة LaTeX').fill('\\sqrt[3]{12}');
  await expect(insert).toBeEnabled();
  await insert.click();
  await expect(stem).toHaveValue('$\\almeaaLTR{\\sqrt[3]{12}}$');

  const original='قارن $\\almeaaLTR{x^12}$';
  await stem.fill(original);
  await page.getByLabel('كود السؤال الجديد').fill('AMBIGUOUS-LTR-SYNTHETIC');
  let posts:any[]=[];
  await page.route('**/api/v1/questions/duplicate-stem-preflight',r=>json(r,{warnings:[]}));
  await page.route('**/api/v1/questions',r=>{
    if(r.request().method()!=='POST')return r.fallback();
    const payload=r.request().postDataJSON();posts.push(payload);
    return json(r,{question:{...summary,version:{...payload.version,version:1},options:payload.version.options.map((o:unknown,index:number)=>({...o as object,index})),skillLinks:payload.version.skillLinks}},201);
  });
  const save=page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true});
  let warning='';
  page.once('dialog',async dialog=>{warning=dialog.message();await dialog.dismiss();});
  await save.click();
  await expect.poll(()=>warning).toContain('ضع الأقواس المعقوفة لتحديد المقصود');
  await expect(save).toBeEnabled();
  expect(posts).toHaveLength(0);
  await expect(stem).toHaveValue(original);
  page.once('dialog',async dialog=>{warning=dialog.message();await dialog.accept();});
  await save.click();
  await expect.poll(()=>posts.length).toBe(1);
  expect(posts[0].version.text).toBe(original);
  expect(posts[0].version.correctOptionIndex).toBe(1);
});
