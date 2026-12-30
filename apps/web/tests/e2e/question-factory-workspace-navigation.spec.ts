import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const teacher={...admin,id:'teacher-1',email:'teacher@example.com',name:'معلم',role:'teacher',roles:['teacher']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}],
  skills:[{id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1}],
};
const summary={id:'question-1',questionCode:'Q-001',currentVersion:1,workflowStatus:'pending_review',ownerType:'platform',ownerId:'',pathId:'path-1',subjectId:'subject-1',assignedTeacherId:'',type:'mcq',difficulty:'medium',examType:'',source:'manual',year:null,hasImage:false,hasVideo:false,hasExplanation:true,mainSkillId:'skill-main',skillIds:['skill-main'],updatedAt:'2026-12-21T00:00:00Z'};
async function auth(page:Page,user:typeof admin|typeof teacher){
  await page.route('**/api/v1/auth/me',r=>json(r,{user}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-qf6a'}));
}
async function mockBase(page:Page, questionRequests:string[]=[]){
  await page.route('**/api/v1/auth/admin/users?**',r=>json(r,{users:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,{...taxonomy,snapshot:'TAX-SNAPSHOT-NAV',levels:[]}));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:1,approved:0,pendingReview:1,unlinked:0,mainSkillCoverage:1,subSkillCoverage:0,skills:[{skillId:'skill-main',relationType:'main',questionCount:1}],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions?**',r=>{questionRequests.push(r.request().url());return json(r,{items:[summary],page:1,limit:50,hasMore:false});});
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[]}));
}
test.setTimeout(90000);

test('admin gets factory workspace tabs without bank regression or extra question fetches', async ({page})=>{
  const questionRequests:string[]=[];
  await auth(page,admin); await mockBase(page,questionRequests);
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('heading',{name:'مركز بنك الأسئلة'})).toBeVisible({timeout:30000});
  const bankTab=page.getByRole('tab',{name:'بنك الأسئلة'});
  const factoryTab=page.getByRole('tab',{name:'مصنع الأسئلة'});
  const collectionsTab=page.getByRole('tab',{name:'المجموعات'});
  const reviewTab=page.getByRole('tab',{name:'المراجعة'});
  await expect(page.getByRole('tablist',{name:'مساحة عمل بنك الأسئلة'})).toBeVisible({timeout:30000});
  await expect(bankTab).toHaveAttribute('aria-selected','true');
  await expect(factoryTab).toBeVisible();
  await expect(collectionsTab).toBeVisible();
  await expect(reviewTab).toBeVisible();
  await expect(page.getByLabel('مسار فلتر الأسئلة')).toBeVisible();
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toHaveCount(0);
  await bankTab.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(factoryTab).toHaveAttribute('aria-selected','true');
  await expect(factoryTab).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(bankTab).toHaveAttribute('aria-selected','true');
  await expect(bankTab).toBeFocused();
  const operations=page.getByRole('group',{name:'عمليات مصنع الأسئلة'});
  const callsBefore=questionRequests.length;
  await factoryTab.click();
  await expect(factoryTab).toHaveAttribute('aria-selected','true');
  await expect(operations).toBeVisible();
  await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible();
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toHaveCount(0);
  const importOperation=operations.getByRole('button',{name:'الاستيراد الجماعي'});
  const updateOperation=operations.getByRole('button',{name:'تحديث الأسئلة'});
  const exportOperation=operations.getByRole('button',{name:'تصدير الحزمة'});
  await expect(exportOperation).toBeVisible();
  await importOperation.click();
  await expect(importOperation).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toBeVisible();
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toHaveCount(0);
  await updateOperation.click();
  await expect(updateOperation).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toBeVisible();
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toHaveCount(0);
  await exportOperation.click();
  await expect(exportOperation).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('region',{name:'تصدير حزمة المصنع'})).toBeVisible();
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toHaveCount(0);
  expect(questionRequests.length).toBe(callsBefore);
  await operations.getByRole('button',{name:'إنشاء سؤال'}).click();
  await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible();

  await bankTab.click();
  await expect(bankTab).toHaveAttribute('aria-selected','true');
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await expect(factoryTab).toHaveAttribute('aria-selected','true');
  await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible();

  await page.getByRole('button',{name:'إدارة البنوك',exact:true}).click();
  await expect(collectionsTab).toHaveAttribute('aria-selected','true');
  await page.getByRole('tab',{name:'المراجعة'}).click();
  await expect(reviewTab).toHaveAttribute('aria-selected','true');
  await expect(page.getByLabel('حالة فلتر الأسئلة')).toHaveValue('pending_review');
  await bankTab.click();
  await expect(bankTab).toHaveAttribute('aria-selected','true');
  await expect(page.getByLabel('حالة فلتر الأسئلة')).toHaveValue('');
});

test('teacher factory navigation keeps authoring but not admin import/update controls', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await auth(page,teacher); await mockBase(page);
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('tab',{name:'مصنع الأسئلة'})).toBeVisible({timeout:30000});
  await expect(page.getByRole('tab',{name:'المجموعات'})).toHaveCount(0);
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toHaveCount(0);
  await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible();
  const operations=page.getByRole('group',{name:'عمليات مصنع الأسئلة'});
  await expect(operations.getByRole('button',{name:'إنشاء سؤال'})).toBeVisible();
  await expect(operations.getByRole('button',{name:'الاستيراد الجماعي'})).toHaveCount(0);
  await expect(operations.getByRole('button',{name:'تحديث الأسئلة'})).toHaveCount(0);
  await expect(operations.getByRole('button',{name:'تصدير الحزمة'})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth)).toBe(false);
});

for (const [width, height] of [[390,844],[820,1180],[1440,900]]) {
  test(`admin factory tabs fit the RTL viewport at ${width}px`, async ({page}, testInfo)=>{
    await page.setViewportSize({width,height});
    await auth(page,admin); await mockBase(page);
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await expect(page.getByRole('tablist',{name:'مساحة عمل بنك الأسئلة'})).toBeVisible({timeout:30000});
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
    await expect(page.getByLabel('كود السؤال الجديد')).toBeVisible({timeout:30000});
    await page.screenshot({path:testInfo.outputPath(`qf6b-factory-${width}.png`),fullPage:true});
    await page.getByRole('group',{name:'عمليات مصنع الأسئلة'}).getByRole('button',{name:'الاستيراد الجماعي'}).click();
    await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toBeVisible();
    await page.getByRole('tab',{name:'المراجعة'}).click();
    await expect(page.getByRole('tab',{name:'المراجعة'})).toHaveAttribute('aria-selected','true');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1)).toBe(false);
  });
}
