import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-1',code:'TAH',name:'التحصيلي',description:'',sortOrder:1}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MTH',name:'الرياضيات',sortOrder:1}],
  skills:[
    {id:'skill-1',subjectId:'subject-1',code:'ALG',name:'الجبر',description:'العمليات الجبرية',kind:'main',sortOrder:1},
    {id:'skill-2',subjectId:'subject-1',parentSkillId:'skill-1',code:'ALG-LIN',name:'المعادلات الخطية',description:'حل المعادلات',kind:'sub',sortOrder:2},
    {id:'skill-3',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'عمليات عددية',kind:'main',sortOrder:3},
  ],
};
const adminTaxonomy={...taxonomy,snapshot:'TAX-SNAPSHOT-TEST-1',levels:[],paths:taxonomy.paths.map((p)=>({...p,status:'active'})),subjects:taxonomy.subjects.map((s)=>({...s,status:'active'})),skills:taxonomy.skills.map((s)=>({...s,status:'active'}))};
const collection={id:'col-1',pathId:'path-1',subjectId:'subject-1',name:'بنك الجبر',description:'أسئلة أساسية',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false,sortOrder:1};

function readStoredZip(bytes:Buffer):Map<string,Buffer>{
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-22-65535);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0) throw new Error('ZIP EOCD not found');
  const count=view.getUint16(eocd+10,true);
  let ptr=view.getUint32(eocd+16,true);
  const entries=new Map<string,Buffer>();
  for(let n=0;n<count;n++){
    if(view.getUint32(ptr,true)!==0x02014b50) throw new Error('ZIP central directory signature mismatch');
    const compression=view.getUint16(ptr+10,true);
    const size=view.getUint32(ptr+20,true);
    const nameLen=view.getUint16(ptr+28,true), extraLen=view.getUint16(ptr+30,true), commentLen=view.getUint16(ptr+32,true);
    const localOffset=view.getUint32(ptr+42,true);
    const name=bytes.subarray(ptr+46,ptr+46+nameLen).toString('utf8');
    if(compression!==0) throw new Error('Expected store-only ZIP entry: '+name);
    const lnameLen=view.getUint16(localOffset+26,true), lextraLen=view.getUint16(localOffset+28,true);
    const start=localOffset+30+lnameLen+lextraLen;
    entries.set(name,bytes.subarray(start,start+size));
    ptr+=46+nameLen+extraLen+commentLen;
  }
  return entries;
}

async function openExport(page:Page, adminBootstrapCalls:{count:number}){
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-export-bundle'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>{adminBootstrapCalls.count++;return json(r,adminTaxonomy);});
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:0,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[collection]}));
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تصدير الحزمة'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await expect(page.getByRole('region',{name:'تصدير حزمة المصنع'})).toBeVisible();
}
test.setTimeout(90000);

test('admin downloads a complete AI export ZIP with real taxonomy, schema and a working validator', async ({page}, testInfo)=>{
  const adminBootstrapCalls={count:0};
  await openExport(page,adminBootstrapCalls);
  expect(adminBootstrapCalls.count).toBe(0);
  const [download]=await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button',{name:'تنزيل حزمة التصدير الكاملة (ZIP)'}).click(),
  ]);
  expect(download.suggestedFilename()).toBe('almeaa-question-factory-tah-mth.zip');
  expect(adminBootstrapCalls.count).toBe(1);
  await expect(page.getByRole('status')).toContainText('3 مهارة نشطة');
  await expect(page.getByRole('status')).toContainText('1 مجموعة');
  await page.getByRole('region',{name:'تصدير حزمة المصنع'}).scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('qf4d-export-panel-1440.png')});
  const zip=await readFile((await download.path())!);
  const entries=readStoredZip(zip);
  expect([...entries.keys()].every((name)=>name.startsWith('almeaa-question-factory-tah-mth/'))).toBe(true);
  expect([...entries.keys()].some((name)=>name.includes('..'))).toBe(false);
  const paths=[...entries.keys()].map((name)=>name.split('/').slice(1).join('/'));
  expect(paths).toEqual(expect.arrayContaining(['manifest.json','AGENTS.md','README_AR.md','taxonomy.json','skills-guide.json','questions.schema.json','questions.template.json','examples.json','rendering-rules.json','validate-package.mjs','local-agent.mjs','question-factory-kit.json']));
  const text=(path:string)=>entries.get('almeaa-question-factory-tah-mth/'+path)!.toString('utf8');
  const manifest=JSON.parse(text('manifest.json')) as {bundleFormat:string;rootDirectory:string;taxonomySnapshot:string;files:Array<{path:string;bytes:number}>;limits:{maxItemsPerPackage:number}};
  expect(manifest.bundleFormat).toBe('almeaa-question-factory-export-bundle/v1');
  expect(manifest.rootDirectory).toBe('almeaa-question-factory-tah-mth');
  expect(manifest.limits.maxItemsPerPackage).toBe(1000);
  expect(manifest.taxonomySnapshot).toBe('TAX-SNAPSHOT-TEST-1');
  expect(manifest.files.map((file)=>file.path).sort()).toEqual(paths.filter((path)=>path!=='manifest.json').sort());
  for(const file of manifest.files) expect(file.bytes).toBe(Buffer.byteLength(text(file.path),'utf8'));
  const taxonomyDoc=JSON.parse(text('taxonomy.json')) as {taxonomySnapshot:string;skills:Array<{code:string}>;scope:{pathId:string;subjectId:string}};
  expect(taxonomyDoc.taxonomySnapshot).toBe(manifest.taxonomySnapshot);
  expect(taxonomyDoc.scope).toMatchObject({pathId:'path-1',subjectId:'subject-1'});
  expect(taxonomyDoc.skills.map((skill)=>skill.code)).toEqual(['ALG','ALG-LIN','NUM']);
  const guide=JSON.parse(text('skills-guide.json')) as {skills:Array<{code:string;parentSkillCode?:string;selectableForAuthoring:boolean}>};
  expect(guide.skills.find((skill)=>skill.code==='ALG-LIN')?.parentSkillCode).toBe('ALG');
  expect(guide.skills.filter(skill=>skill.selectableForAuthoring).map(skill=>skill.code)).toEqual(['ALG-LIN','NUM']);
  expect(JSON.parse(text('questions.schema.json')).title).toContain('ALMEAA external written MCQ package');
  const template=JSON.parse(text('questions.template.json')) as {schemaVersion:number;taxonomySnapshot:string;items:Array<{skillCode:string}>};
  expect(template.schemaVersion).toBe(1);
  expect(template.taxonomySnapshot).toBe(manifest.taxonomySnapshot);
  expect(template.items[0].skillCode).toBe('ALG-LIN');
  const examples=JSON.parse(text('examples.json')) as {examples:Array<{package:{items:unknown[]}}>};
  expect(examples.examples[0].package.items).toHaveLength(2);
  expect(JSON.parse(text('rendering-rules.json')).forbiddenItemKeys).toEqual(expect.arrayContaining(['imageHash','pdfPageIndex','owner','workflowStatus']));
  expect(text('validate-package.mjs')).toContain('export function validatePackage');
  expect(text('local-agent.mjs')).toContain('export function validatePackage');
  expect(text('README_AR.md')).toContain('--offline');
  expect(text('README_AR.md')).toContain('كل اختيار في حقل مستقل');
  expect(text('README_AR.md')).toContain('لا تدمج السؤال والاختيارات في صورة واحدة');
  expect(text('AGENTS.md')).toContain('never add manual option letters');
  expect(JSON.parse(text('rendering-rules.json')).rules.join(' ')).toContain('automatically');
  const directionRules=JSON.parse(text('rendering-rules.json'));
  expect(directionRules.canonicalMathExamples.arabicMixedNumber).toBe('$٢٣\\frac{٣}{٤}$');
  expect(directionRules.canonicalMathExamples.arabicInequality).toBe('$س < −٦$');
  expect(directionRules.rules.join(' ')).toContain('never reverse operands');
  expect(text('README_AR.md')).toContain('لا تغيّر اتجاه سؤال موجود');

  await expect(page.getByText('التأليف المحلي بدون اشتراك إضافي (اختياري)')).toBeVisible();
  expect(JSON.parse(text('question-factory-kit.json')).schemaVersion).toBe('almeaa-question-factory-kit/v2');

  const dir=await mkdtemp(join(tmpdir(),'almeaa-export-'));
  try{
    for(const name of paths) await writeFile(join(dir,name),entries.get('almeaa-question-factory-tah-mth/'+name)!);
    const valid=spawnSync(process.execPath,['validate-package.mjs','questions.template.json'],{cwd:dir,encoding:'utf8'});
    expect(valid.status, valid.stderr||valid.stdout).toBe(0);
    expect(valid.stdout).toContain('"ok": true');
    await writeFile(join(dir,'valid-example.json'),JSON.stringify(examples.examples[0].package));
    expect(spawnSync(process.execPath,['validate-package.mjs','valid-example.json'],{cwd:dir,encoding:'utf8'}).status).toBe(0);
    const parent=structuredClone(template); parent.items[0].skillCode='ALG';
    await writeFile(join(dir,'branched-parent.json'),JSON.stringify(parent));
    const invalidParent=spawnSync(process.execPath,['validate-package.mjs','branched-parent.json'],{cwd:dir,encoding:'utf8'});
    expect(invalidParent.status).toBe(1);
    expect(invalidParent.stdout).toContain('unknown_skill');
    await writeFile(join(dir,'stale-package.json'),JSON.stringify({...template,taxonomySnapshot:'STALE'}));
    const stale=spawnSync(process.execPath,['validate-package.mjs','stale-package.json'],{cwd:dir,encoding:'utf8'});
    expect(stale.status).toBe(1);
    expect(stale.stdout).toContain('snapshot_mismatch');
    const bad=structuredClone(template) as {items:Array<{skillCode:string}>};
    bad.items[0].skillCode='NOT-A-REAL-SKILL';
    await writeFile(join(dir,'bad-package.json'),JSON.stringify(bad));
    const invalid=spawnSync(process.execPath,['validate-package.mjs','bad-package.json'],{cwd:dir,encoding:'utf8'});
    expect(invalid.status).toBe(1);
    expect(invalid.stdout).toContain('unknown_skill');
  }finally{
    await rm(dir,{recursive:true,force:true});
  }
});

test('admin selects actual skills and downloads exact 20 and 100 item non-importable authoring requests', async ({page})=>{
  const calls={count:0};
  await openExport(page,calls);
  const panel=page.getByRole('region',{name:'طلب تأليف دفعة أسئلة'});
  await panel.getByRole('button',{name:'تحميل المهارات للتوزيع'}).click();
  await expect(panel.getByRole('checkbox',{name:/الجبر/})).toHaveCount(0);
  await panel.getByRole('checkbox',{name:/الأعداد/}).check();
  await panel.getByRole('checkbox',{name:/المعادلات الخطية/}).check();
  await panel.getByLabel('البنك المطلوب (اختياري)').selectOption('col-1');
  await panel.getByLabel('نوع المصدر').selectOption('authorized_reference');
  await expect(panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'})).toBeDisabled();
  await panel.getByLabel('عنوان المصدر (اختياري)').fill('مرجع مصرح');
  await panel.getByLabel('مرجع المصدر (اختياري)').fill('REF-123');
  await panel.getByLabel('حقوق الاستخدام').selectOption('operator_confirmed');
  await expect(panel.getByRole('status')).toContainText('مجموع التوزيع: 20 / 20 سؤال');
  const [zipDownload]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'تنزيل حزمة طلب التأليف (ZIP)'}).click()]);
  const zip=readStoredZip(await readFile((await zipDownload.path())!));
  const content=(name:string)=>zip.get('almeaa-question-factory-tah-mth/'+name)!.toString('utf8');
  const request20=JSON.parse(content('authoring-request.json'));
  expect(request20.kind).toBe('almeaa-authoring-request/v1');
  expect(request20.count).toBe(20);
  expect(request20.bank).toEqual({id:'col-1',name:'بنك الجبر'});
  expect(request20.sourceDeclaration).toEqual({mode:'authorized_reference',title:'مرجع مصرح',reference:'REF-123',rights:'operator_confirmed'});
  expect(request20.questionType).toBe('mcq');
  expect(request20.slots).toHaveLength(20);
  expect(request20.allocation).toEqual([{skillCode:'ALG-LIN',count:10},{skillCode:'NUM',count:10}]);
  expect(request20.taxonomySnapshot).toBe('TAX-SNAPSHOT-TEST-1');
  expect(request20.slots.every((s:Record<string,unknown>)=>!('text' in s)&&!('correctOptionIndex' in s))).toBe(true);
  expect(JSON.parse(content('questions.template.json')).items).toHaveLength(1);
  expect(JSON.parse(content('manifest.json')).files.some((f:{path:string})=>f.path==='authoring-request.json')).toBe(true);
  const [jsonSame]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'}).click()]);
  expect(JSON.parse(await readFile((await jsonSame.path())!,'utf8'))).toEqual(request20);
  await panel.getByLabel('عدد الأسئلة (1–100)').fill('1');
  await expect(panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'})).toBeDisabled();
  await expect(panel.getByText(/عدد المهارات أكبر من عدد الأسئلة/)).toBeVisible();
  await panel.getByRole('button',{name:'100 سؤال',exact:true}).click();
  await panel.getByLabel('لغة المحتوى').selectOption('en');
  await panel.getByLabel('اتجاه الرياضيات').selectOption('ltr');
  await panel.getByLabel('حروف الاختيارات').selectOption('latin');
  await expect(panel.getByRole('status')).toContainText('مجموع التوزيع: 100 / 100 سؤال');
  const [json100]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'}).click()]);
  const request100=JSON.parse(await readFile((await json100.path())!,'utf8'));
  expect(request100.count).toBe(100);
  expect(request100.slots).toHaveLength(100);
  expect(request100.allocation).toEqual([{skillCode:'ALG-LIN',count:50},{skillCode:'NUM',count:50}]);
  expect(request100.requestId).not.toBe(request20.requestId);
  expect(request100.language).toBe('en');
  expect(request100.presentation).toEqual({mathDirection:'ltr',optionLabelStyle:'latin'});
  expect(request100.skills.map((s:{id:string})=>s.id)).toEqual(['skill-2','skill-3']);
  await panel.getByLabel('عدد الأسئلة (1–100)').fill('101');
  await expect(panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'})).toBeDisabled();
  await panel.getByRole('button',{name:'20 سؤال',exact:true}).click();
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[{...collection,isArchived:true}]}));
  await panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'}).click();
  await expect(panel.getByRole('alert')).toContainText('تغيّر التصنيف أو البنك');
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[collection]}));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,{...adminTaxonomy,snapshot:'CHANGED-SNAPSHOT'}));
  await panel.getByRole('button',{name:'تنزيل طلب التأليف (JSON)'}).click();
  await expect(panel.getByRole('alert')).toContainText('تغيّر التصنيف');
});
