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
async function openQuestionBank(page:Page){
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-factory-kit'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:0,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[collection]}));
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
}
test.setTimeout(90000);

test('admin downloads an authoring kit with the real selected taxonomy and template', async ({page})=>{
  await openQuestionBank(page);
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'تنزيل حزمة التأليف (JSON)'}).click(),
  ]);
  expect(download.suggestedFilename()).toBe('almeaa-question-factory-tah-mth.json');
  const filePath=await download.path();
  expect(filePath).not.toBeNull();
  const kit=JSON.parse(await readFile(filePath!,'utf8')) as {
    scope:{pathId:string;pathCode:string;subjectId:string;subjectCode:string};
    codePrefix:string;questionCodeTemplate:string;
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
});

test('admin loads a JSON question file into the import manifest and dry-runs a custom TAH-MTH code', async ({page})=>{
  let posted: { dryRun: boolean; batchId: string; items: Array<{questionCode:string; version?:{sourceMeta?:Record<string,unknown>}}> } | null=null;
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
  expect(posted?.items?.[0]?.version?.sourceMeta).not.toHaveProperty('imageHash');
  expect(posted?.batchId).toBe('BATCH_TAH_MTH_FILE');
  await expect(page.getByText('الدفعة جاهزة للاستيراد.',{exact:true})).toBeVisible();
});
