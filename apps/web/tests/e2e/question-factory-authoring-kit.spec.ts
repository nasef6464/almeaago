import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-1',code:'TAH',name:'التحصيلي',description:'',sortOrder:1}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MTH',name:'الرياضيات',sortOrder:1}],
  skills:[{id:'skill-1',subjectId:'subject-1',code:'ALG',name:'الجبر',description:'',kind:'main',sortOrder:1}],
};
const collection={id:'col-1',pathId:'path-1',subjectId:'subject-1',name:'بنك الجبر',description:'أسئلة أساسية',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false,sortOrder:1};
const adminTaxonomy={...taxonomy,snapshot:'TAX-SNAPSHOT-TEST-1',levels:[],paths:taxonomy.paths.map((p)=>({...p,status:'active'})),subjects:taxonomy.subjects.map((s)=>({...s,status:'active'})),skills:taxonomy.skills.map((s)=>({...s,status:'active'}))};
async function openQuestionBank(page:Page, operation:'import'|'export'='import'){
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-factory-kit'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,adminTaxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:0,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[collection]}));
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:operation==='export'?'تصدير الحزمة':'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
}
test.setTimeout(90000);

test('admin downloads an authoring kit with the real selected taxonomy and template', async ({page})=>{
  await openQuestionBank(page,'export');
  await expect(page.getByRole('region',{name:'تصدير حزمة المصنع'})).toBeVisible();
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'تنزيل حزمة التأليف (JSON)'}).click(),
  ]);
  expect(download.suggestedFilename()).toBe('almeaa-question-factory-tah-mth.json');
  const filePath=await download.path();
  expect(filePath).not.toBeNull();
  const kit=JSON.parse(await readFile(filePath!,'utf8')) as {
    schemaVersion:string;taxonomySnapshot:string;
    scope:{pathId:string;pathCode:string;subjectId:string;subjectCode:string};
    codePrefix:string;questionCodeTemplate:string;
    packageContract:{schemaVersion:number;taxonomySnapshot:string;maxItems:number;batchSize:number;example:{skillCode:string};rules:string[]};
    limits:{maxItemsPerPackage:number;maxItemsPerBatch:number};
    skills:Array<{id:string;code:string}>;
    collections:Array<{id:string}>;
    presentationDefault:{optionLabelStyle:string;mathDirection:string};
    itemTemplate:{version:{pathId:string;subjectId:string;skillLinks:Array<{skillId:string}>}};
  };
  expect(kit.scope).toMatchObject({pathId:'path-1',pathCode:'TAH',subjectId:'subject-1',subjectCode:'MTH'});
  expect(kit.codePrefix).toBe('TAH-MTH');
  expect(kit.questionCodeTemplate).toContain('TAH-MTH-');
  expect(kit.skills.map((skill)=>skill.id)).toEqual(['skill-1']);
  expect(kit.collections.map((item)=>item.id)).toEqual(['col-1']);
  expect(kit.presentationDefault).toEqual({optionLabelStyle:'latin',mathDirection:'ltr'});
  expect(kit.itemTemplate.version.pathId).toBe('path-1');
  expect(kit.itemTemplate.version.subjectId).toBe('subject-1');
  expect(kit.itemTemplate.version.skillLinks[0].skillId).toBe('skill-1');
  expect(kit.schemaVersion).toBe('almeaa-question-factory-kit/v2');
  expect(kit.taxonomySnapshot).toBe('TAX-SNAPSHOT-TEST-1');
  expect(kit.packageContract.taxonomySnapshot).toBe(kit.taxonomySnapshot);
  expect(kit.packageContract.example.skillCode).toBe('ALG');
  expect(kit.packageContract.maxItems).toBe(1000);
  expect(kit.packageContract.batchSize).toBe(100);
  expect(kit.packageContract.rules.length).toBeGreaterThan(0);
  expect(kit.limits.maxItemsPerPackage).toBe(1000);
  expect(kit.limits.maxItemsPerBatch).toBe(100);
});

test('admin loads a JSON question file into the import manifest and dry-runs a custom TAH-MTH code', async ({page})=>{
  let posted: { dryRun: boolean; batchId: string; taxonomySnapshot?: string; items: Array<{questionCode:string; version?:{sourceMeta?:Record<string,unknown>}}> } | null=null;
  await page.route('**/api/v1/questions/import-batches',r=>{
    posted=r.request().postDataJSON() as typeof posted;
    return json(r,{status:'PASS',mode:'DRY_RUN',batchId:posted?.batchId??'',requested:1,prepared:1,inserted:0,questionCodes:['TAH-MTH-DOC01-P001-Q01'],issues:[],conflicts:[]});
  });
  await openQuestionBank(page);
  const manifest=[{
    questionCode:'TAH-MTH-DOC01-P001-Q01',
    version:{pathId:'path-1',subjectId:'subject-1',type:'mcq',difficulty:'medium',text:'ما ناتج ٢ + ٢؟',optionsEmbeddedInImage:false,correctOptionIndex:1,options:[{text:'٣',assetId:''},{text:'٤',assetId:''}],explanation:'الإجابة الصحيحة أربعة',skillLinks:[{skillId:'skill-1',relationType:'main'}],sourceMeta:{documentCode:'DOC01',sourceItemId:'DOC01-PDF001-P001-N01',pdfPageIndex:1,printedPageNumber:1,printedQuestionNumber:1}},
  }];
  await page.getByLabel('استيراد ملف JSON').setInputFiles({name:'batch.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(manifest),'utf8')});
  await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue(/TAH-MTH-DOC01-P001-Q01/);
  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_TAH_MTH_FILE');
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect.poll(()=>posted?.items?.[0]?.questionCode).toBe('TAH-MTH-DOC01-P001-Q01');
  expect(posted?.dryRun).toBe(true);
  expect(posted?.taxonomySnapshot).toBe('TAX-SNAPSHOT-TEST-1');
  expect(posted?.items?.[0]?.version?.sourceMeta).not.toHaveProperty('imageHash');
  expect(posted?.batchId).toBe('BATCH_TAH_MTH_FILE');
  await expect(page.getByText('الدفعة جاهزة للاستيراد.',{exact:true})).toBeVisible();
});

test('admin uploads an external factory package and dry-runs the adapted text-only manifest', async ({page})=>{
  let posted: { dryRun: boolean; batchId: string; taxonomySnapshot?: string; items: Array<{questionCode:string; version?:{sourceMeta?:Record<string,unknown>; skillLinks?:Array<{skillId:string;relationType:string}>}}> } | null=null;
  await page.route('**/api/v1/questions/import-batches',r=>{
    posted=r.request().postDataJSON() as typeof posted;
    return json(r,{status:'PASS',mode:'DRY_RUN',batchId:posted?.batchId??'',requested:1,prepared:1,inserted:0,questionCodes:['TAH-MTH-DOC01-P001-Q01'],issues:[],conflicts:[]});
  });
  await openQuestionBank(page,'export');
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'تنزيل حزمة التأليف (JSON)'}).click(),
  ]);
  const kit=JSON.parse(await readFile((await download.path())!,'utf8')) as {
    taxonomySnapshot:string;
    packageContract:{example:Record<string,unknown>};
  };
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toBeVisible();
  const example=structuredClone(kit.packageContract.example) as Record<string,unknown>;
  const pkg={schemaVersion:1,taxonomySnapshot:kit.taxonomySnapshot,items:[{
    ...example,text:'ما ناتج ٢ + ٣؟',options:['٤','٥','٦','٧'],correctOptionIndex:1,explanation:'٢ + ٣ = ٥',
    source:{documentCode:'DOC01',sourceItemId:'DOC01-001',printedPageNumber:1,printedQuestionNumber:1},
  }]};
  await page.getByLabel('استيراد ملف JSON').setInputFiles({name:'ai-package.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg),'utf8')});
  const textarea=page.getByLabel('عناصر الدفعة بصيغة JSON');
  await expect(textarea).toHaveValue(/TAH-MTH-DOC01-P001-Q01/);
  const adapted=JSON.parse(await textarea.inputValue()) as Array<{questionCode:string; version:{sourceMeta:Record<string,unknown>; skillLinks:Array<{skillId:string;relationType:string}>; options:Array<{text:string;assetId:string}>}}>;
  expect(adapted).toHaveLength(1);
  expect(adapted[0].version.skillLinks).toEqual([{skillId:'skill-1',relationType:'main'}]);
  expect(adapted[0].version.sourceMeta).not.toHaveProperty('imageHash');
  expect(adapted[0].version.sourceMeta).not.toHaveProperty('pdfPageIndex');
  expect(adapted[0].version.sourceMeta).toMatchObject({documentCode:'DOC01',sourceItemId:'DOC01-001',printedPageNumber:1,printedQuestionNumber:1});
  expect(adapted[0].version.options.map((option)=>option.text)).toEqual(['٤','٥','٦','٧']);

  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_AI_PACKAGE');
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect.poll(()=>posted?.items?.[0]?.questionCode).toBe('TAH-MTH-DOC01-P001-Q01');
  expect(posted?.dryRun).toBe(true);
  expect(posted?.taxonomySnapshot).toBe('TAX-SNAPSHOT-TEST-1');
  expect(posted?.batchId).toBe('BATCH_AI_PACKAGE');
  expect(posted?.items?.[0]?.version?.sourceMeta).not.toHaveProperty('imageHash');
  expect(posted?.items?.[0]?.version?.sourceMeta).not.toHaveProperty('pdfPageIndex');
  await expect(page.getByText('الدفعة جاهزة للاستيراد.',{exact:true})).toBeVisible();
});

test('admin sees a server taxonomy snapshot rejection with a clear Arabic label', async ({page})=>{
  let posted: { taxonomySnapshot?: string; batchId?: string } | null=null;
  await page.route('**/api/v1/questions/import-batches',r=>{
    posted=r.request().postDataJSON() as typeof posted;
    return json(r,{status:'INVALID',mode:'DRY_RUN',batchId:posted?.batchId??'',requested:1,prepared:1,inserted:0,questionCodes:['TAH-MTH-DOC01-P001-Q01'],issues:[{index:-1,questionCode:'',code:'TAXONOMY_SNAPSHOT_MISMATCH',message:'taxonomy snapshot is missing or stale'}],conflicts:[]},400);
  });
  await openQuestionBank(page);
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill(JSON.stringify([{
    questionCode:'TAH-MTH-DOC01-P001-Q01',
    version:{pathId:'path-1',subjectId:'subject-1',type:'mcq',difficulty:'medium',text:'ما ناتج ٢ + ٢؟',optionsEmbeddedInImage:false,correctOptionIndex:0,options:[{text:'٣',assetId:''},{text:'٤',assetId:''}],explanation:'الإجابة ثلاثة',skillLinks:[{skillId:'skill-1',relationType:'main'}],sourceMeta:{documentCode:'DOC01',sourceItemId:'DOC01-001',printedPageNumber:1,printedQuestionNumber:1}},
  }]));
  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_STALE_SNAPSHOT');
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect(page.getByText('بصمة التصنيف مفقودة أو قديمة. أعد تنزيل حزمة التصدير ثم أعد فحص الدفعة.')).toBeVisible();
  await expect(page.getByText('الدفعة',{exact:true})).toBeVisible();
  expect(posted?.taxonomySnapshot).toBe('TAX-SNAPSHOT-TEST-1');
});

test('optional original request blocks mismatched returned file and edited allocation before preflight', async ({page})=>{
 const posted: Array<{dryRun:boolean;items:unknown[]}>=[];
 await page.route('**/api/v1/questions/import-batches',r=>{
  const value=r.request().postDataJSON();posted.push(value);
  return json(r,{status:'PASS',mode:'DRY_RUN',batchId:value.batchId,requested:20,prepared:20,inserted:0,questionCodes:[],issues:[],conflicts:[]});
 });
 await openQuestionBank(page,'export');
 const authoring=page.getByRole('region',{name:'طلب تأليف دفعة أسئلة'});
 await authoring.getByRole('button',{name:'تحميل المهارات للتوزيع'}).click();
 await authoring.getByRole('checkbox',{name:/الجبر/}).check();
 const [download]=await Promise.all([page.waitForEvent('download'),authoring.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'}).click()]);
 const request=JSON.parse(await readFile((await download.path())!,'utf8'));
 await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
 const attach=page.getByLabel('إرفاق طلب التأليف (اختياري)');
 const file=page.getByLabel('استيراد ملف JSON');
 const upload=(name:string,data:unknown)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 await attach.setInputFiles(upload('authoring-request.json',{...request,bank:{id:'col-1',name:'بنك الجبر'}}));
 await expect(page.getByRole('alert').filter({hasText:'اختر البنك المحدد'})).toBeVisible();
 await attach.setInputFiles(upload('authoring-request.json',request));
 await expect(page.getByRole('status').filter({hasText:'طلب مرفق: 20 سؤال'})).toBeVisible();
 const pkg={schemaVersion:1,taxonomySnapshot:request.taxonomySnapshot,items:request.slots.map((slot:Record<string,unknown>,i:number)=>({...slot,text:'سؤال '+i,options:['1','2'],correctOptionIndex:0,explanation:'شرح',presentation:request.presentation}))};
 await file.setInputFiles(upload('wrong.json',{...pkg,items:pkg.items.slice(1)}));
 await expect(page.getByRole('alert').filter({hasText:'عدد الأسئلة لا يطابق'})).toBeVisible();
 const draft=page.getByLabel('عناصر الدفعة بصيغة JSON');
 await expect(draft).toHaveValue('[]');
 await page.getByLabel('معرف دفعة الاستيراد').fill('ORIGINAL_MATCH');
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 expect(posted).toHaveLength(0);
 await file.setInputFiles(upload('questions.json',pkg));
 await expect(draft).toHaveValue(/ORIG-/);
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 await expect.poll(()=>posted.length).toBe(1);
 expect(posted[0].items).toHaveLength(20);
 const manifest=JSON.parse(await draft.inputValue());
 manifest[0].version.skillLinks[0].skillId='other';
 await draft.fill(JSON.stringify(manifest));
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 await expect(page.getByRole('alert').filter({hasText:'لا يطابق خانات'})).toBeVisible();
 expect(posted).toHaveLength(1);
});

test('attached bank request rechecks current bank name before each dry-run and write',async({page})=>{
 const posted:boolean[]=[];
 await page.route('**/api/v1/questions/import-batches',r=>{
  const v=r.request().postDataJSON();posted.push(v.dryRun);
  return json(r,{status:'PASS',mode:'DRY_RUN',batchId:v.batchId,requested:20,prepared:20,inserted:0,questionCodes:[],issues:[],conflicts:[]});
 });
 await openQuestionBank(page,'export');
 const authoring=page.getByRole('region',{name:'طلب تأليف دفعة أسئلة'});
 await authoring.getByRole('button',{name:'تحميل المهارات للتوزيع'}).click();
 await authoring.getByRole('checkbox',{name:/الجبر/}).check();
 await authoring.getByLabel('البنك المطلوب (اختياري)').selectOption('col-1');
 const [download]=await Promise.all([page.waitForEvent('download'),authoring.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'}).click()]);
 const request=JSON.parse(await readFile((await download.path())!,'utf8'));
 await page.getByLabel('بنك فلتر الأسئلة').selectOption('col-1');
 await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
 const upload=(name:string,data:unknown)=>({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 await page.getByLabel('إرفاق طلب التأليف (اختياري)').setInputFiles(upload('authoring-request.json',request));
 await expect(page.getByRole('status').filter({hasText:'طلب مرفق: 20 سؤال'})).toBeVisible();
 const pkg={schemaVersion:1,taxonomySnapshot:request.taxonomySnapshot,items:request.slots.map((slot:Record<string,unknown>,i:number)=>({...slot,text:'سؤال '+i,options:['1','2'],correctOptionIndex:0,explanation:'شرح',presentation:request.presentation}))};
 await page.getByLabel('استيراد ملف JSON').setInputFiles(upload('questions.json',pkg));
 await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue(/ORIG-/);
 await page.getByLabel('معرف دفعة الاستيراد').fill('MATCH_RENAME');
 let bankName='بنك جديد';
 await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[{...collection,name:bankName}]}));
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 await expect(page.getByRole('alert').filter({hasText:'البنك المحدد'})).toBeVisible();
 expect(posted).toEqual([]);
 bankName=collection.name;
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 await expect(page.getByText('الدفعة جاهزة للاستيراد.',{exact:true})).toBeVisible();
 expect(posted).toEqual([true]);
 bankName='بنك معاد تسميته';
 await page.getByRole('button',{name:'استيراد الدفعة للمراجعة'}).click();
 await expect(page.getByRole('alert').filter({hasText:'البنك المحدد'})).toBeVisible();
 expect(posted).toEqual([true]);
 bankName=collection.name;
 await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,{...adminTaxonomy,snapshot:'CHANGED'}));
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 await expect(page.getByRole('alert').filter({hasText:'تغيّر نطاق التصنيف'})).toBeVisible();
 expect(posted).toEqual([true]);
 await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,adminTaxonomy));
 let release!:()=>void,started!:()=>void;
 const wait=new Promise<void>(resolve=>{release=resolve;});
 const begun=new Promise<void>(resolve=>{started=resolve;});
 await page.route('**/api/v1/questions/collections?**',async r=>{started();await wait;return json(r,{items:[collection]});});
 await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
 await begun;
 const draft=page.getByLabel('عناصر الدفعة بصيغة JSON');
 const changed=JSON.parse(await draft.inputValue());changed[0].version.text='تعديل أثناء التحقق';
 await draft.fill(JSON.stringify(changed));
 const response=page.waitForResponse(r=>r.url().includes('/api/v1/questions/collections?'));
 release();await response;
 await page.waitForTimeout(200);
 expect(posted).toEqual([true]);
});

test('math preflight warns before import, cancellation writes nothing, and Unicode is not rewritten', async ({page})=>{
  const calls:boolean[]=[];
  await page.route('**/api/v1/questions/import-batches',r=>{
    const data=r.request().postDataJSON() as {dryRun:boolean;batchId:string;items:unknown[]};
    calls.push(data.dryRun);
    return json(r,{status:data.dryRun?'PASS':'IMPORTED',mode:data.dryRun?'DRY_RUN':'WRITE',batchId:data.batchId,requested:1,prepared:1,inserted:data.dryRun?0:1,questionCodes:['MATH-1'],issues:[],conflicts:[]});
  });
  await openQuestionBank(page);
  const manifest=[{questionCode:'MATH-1',version:{pathId:'path-1',subjectId:'subject-1',type:'mcq',text:'H₂O ⇌ CO₂',correctOptionIndex:0,options:[{text:'$\\frac{1}{$'},{text:'٥'}],skillLinks:[{skillId:'skill-1',relationType:'main'}]}}];
  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_MATH_WARN');
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill(JSON.stringify(manifest));
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect(page.getByTestId('question-authoring-math-warnings')).toContainText('الخيار 1');
  await expect(page.getByRole('button',{name:'استيراد الدفعة للمراجعة'})).toBeEnabled();
  await page.getByRole('button',{name:'استيراد الدفعة للمراجعة'}).click();
  await page.getByTestId('confirm-dialog-cancel').click();
  expect(calls).toEqual([true]);
  await expect(page.getByRole('button',{name:'استيراد الدفعة للمراجعة'})).toBeEnabled();
  await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue(/H₂O ⇌ CO₂/);
  await page.getByRole('button',{name:'استيراد الدفعة للمراجعة'}).click();
  await page.getByTestId('confirm-dialog-confirm').click();
  await expect.poll(()=>calls).toEqual([true,false]);
});

test('authoring allocation offers precise child skills and excludes a parent with active children', async ({page})=>{
  await openQuestionBank(page,'export');
  const branched = {...adminTaxonomy,skills:[...adminTaxonomy.skills,{id:'child-1',subjectId:'subject-1',code:'ALG-SUB',name:'مهارة فرعية',description:'',kind:'sub',parentSkillId:'skill-1',sortOrder:2,status:'active'}]};
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,branched));
  const panel=page.getByRole('region',{name:'طلب تأليف دفعة أسئلة'});
  await panel.getByRole('button',{name:'تحميل المهارات للتوزيع'}).click();
  await expect(panel.getByRole('checkbox',{name:/مهارة فرعية/})).toBeVisible();
  await expect(panel.getByRole('checkbox',{name:/الجبر/})).toHaveCount(0);
  await panel.getByRole('button',{name:'اختيار الكل'}).click();
  await expect(panel.getByRole('checkbox',{name:/مهارة فرعية/})).toBeChecked();
  await expect(panel.getByText(/المهارات المحددة: 1 — مجموع التوزيع: 20/)).toBeVisible();
});

test('51-question valid batch and a bounded unscanned field remain distinct from syntax errors', async ({page})=>{
  const calls:boolean[]=[];
  await page.route('**/api/v1/questions/import-batches',r=>{
    const data=r.request().postDataJSON() as {dryRun:boolean;batchId:string;items:unknown[]};
    calls.push(data.dryRun);
    return json(r,{status:data.dryRun?'PASS':'IMPORTED',mode:data.dryRun?'DRY_RUN':'WRITE',batchId:data.batchId,requested:data.items.length,prepared:data.items.length,inserted:data.dryRun?0:data.items.length,questionCodes:[],issues:[],conflicts:[]});
  });
  await openQuestionBank(page);
  const manifest=Array.from({length:51},(_,i)=>({questionCode:'MATH-'+i,version:{pathId:'path-1',subjectId:'subject-1',type:'mcq',text:'$x$ $y$ $z$',correctOptionIndex:0,options:[{text:'$x$'},{text:'5'}],skillLinks:[{skillId:'skill-1',relationType:'main'}]}}));
  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_51');
  const jsonField=page.getByLabel('عناصر الدفعة بصيغة JSON');
  await jsonField.fill(JSON.stringify(manifest));
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect(page.getByRole('button',{name:'استيراد الدفعة للمراجعة'})).toBeEnabled();
  await expect(page.getByTestId('question-authoring-math-warnings')).toHaveCount(0);
  manifest[50].version.text='$'+'x'.repeat(2500)+'$';
  await jsonField.fill(JSON.stringify(manifest));
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect(page.getByTestId('question-authoring-math-warnings')).toContainText('سؤال 51');
  await expect(page.getByTestId('question-authoring-math-warnings')).toContainText('ليست نتيجة خطأ');
  await expect(page.getByRole('button',{name:'استيراد الدفعة للمراجعة'})).toBeEnabled();
  let dialogs=0;
  page.on('dialog',d=>{dialogs++;void d.dismiss();});
  await page.getByRole('button',{name:'استيراد الدفعة للمراجعة'}).click();
  await expect.poll(()=>calls).toEqual([true,true,false]);
  expect(dialogs).toBe(0);
});

test('batch numeric choice is applied without replacing explicit per-question numeric style',async({page})=>{
  const requests:Array<{dryRun:boolean;items:Array<{version:{sourceMeta:{learnerPresentation:{numericStyle:string}}}}>}>=[];
  await page.route('**/api/v1/questions/import-batches',r=>{
    const body=r.request().postDataJSON(); requests.push(body);
    return json(r,{status:'PASS',mode:'DRY_RUN',batchId:body.batchId,requested:2,prepared:2,inserted:0,questionCodes:['NUM-1','NUM-2'],issues:[],conflicts:[]});
  });
  await openQuestionBank(page);
  const version={pathId:'path-1',subjectId:'subject-1',type:'mcq',text:'قيمة $\\sqrt{17}$',correctOptionIndex:0,options:[{text:'١'},{text:'٢'}],skillLinks:[{skillId:'skill-1',relationType:'main'}]};
  await page.getByLabel('معرف دفعة الاستيراد').fill('NUM_POLICY_'+Date.now());
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill(JSON.stringify([
    {questionCode:'NUM-1',version},
    {questionCode:'NUM-2',version:{...version,text:'قيمة $\\frac{3}{4}$',sourceMeta:{learnerPresentation:{numericStyle:'preserve'}}}}
  ]));
  await page.getByLabel('شكل أرقام الدفعة').selectOption('western');
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect.poll(()=>requests.length).toBe(1);
  expect(requests[0].items.map(x=>x.version.sourceMeta.learnerPresentation.numericStyle)).toEqual(['western','preserve']);
});
