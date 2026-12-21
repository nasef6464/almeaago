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
