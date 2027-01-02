import {expect,test,type Page,type Route} from '@playwright/test';
const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const teacher={...admin,id:'teacher-1',role:'teacher',roles:['teacher'],name:'معلم'};
const taxonomy={paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}]};
const summary={id:'assessment-1',code:'QNT-MOCK-1',title:'محاكي القدرات الكمي',pathId:'path-1',subjectId:'subject-1',kind:'normal',workflowStatus:'draft',ownerType:'platform',revision:2,currentVersion:1,isPublished:false,updatedAt:'2026-09-26T10:00:00Z'};
const detail={...summary,ownerUserId:'',ownerSchoolId:'',assignedTeacherId:'',reviewerNotes:'',isVisible:true,version:{version:1,accessType:'free',title:summary.title,description:'اختبار تجريبي',pathId:'path-1',subjectId:'subject-1',kind:'normal',normalMode:'practice',showExplanations:true,showAnswers:true,showResultsReport:true,returnToSourceOnFinish:false,maxAttempts:2,passingScore:60,timeLimitSeconds:null,randomizeQuestions:false,randomizeOptions:false,showProgressBar:true,requireAnswerBeforeNext:false,allowQuestionReview:true,optionLayout:'vertical',mockCategory:'',mockTargetScore:null,mockStrictSectionLock:null,mockPresentationMode:'',presentation:{},revisionNote:''},sections:[],questions:[{questionId:'q-1',questionVersion:3,sectionId:'',sortOrder:1,points:1}]};
function json(r:Route,b:unknown,s=200){return r.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)})}
async function mock(page:Page,user=admin){await page.route('**/api/v1/auth/me',r=>json(r,{user}));await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));await page.route('**/api/v1/taxonomy/bootstrap**',r=>json(r,taxonomy));await page.route('**/api/v1/assessments**',r=>{const u=new URL(r.request().url());if(r.request().method()==='GET'&&u.pathname==='/api/v1/assessments')return json(r,{items:[summary],page:1,limit:50,hasMore:false});if(r.request().method()==='GET')return json(r,{assessment:detail});return json(r,{assessment:detail})});await page.route('**/api/v1/questions**',r=>json(r,{items:[{id:'q-2',questionCode:'QDR-002',currentVersion:4,pathId:'path-1',subjectId:'subject-1',workflowStatus:'approved',type:'text',text:'إذا كان $2+3$ فما قيمة س؟',imageAssetId:'',difficulty:'easy'}],page:1,limit:50,hasMore:false}))}
test('assessment center desktop and builder use bounded version-pinned questions',async({page})=>{await mock(page);await page.setViewportSize({width:1440,height:1000});await page.goto('/admin-dashboard/assessments');await expect(page.getByRole('heading',{name:'مركز الاختبارات'})).toBeVisible();await expect(page.getByText('محاكي القدرات الكمي')).toBeVisible();await page.getByRole('button',{name:'فتح / تعديل'}).click();await expect(page.getByRole('heading',{name:'تعديل الاختبار'})).toBeVisible();await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الصلاحيات والنشر'}).click();await expect(page.getByLabel('سياسة وصول الاختبار')).toHaveValue('free');await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الأسئلة',exact:true}).click();await expect(page.getByText('QDR-002')).toBeVisible();await expect(page.locator('article').filter({hasText:'QDR-002'}).locator('.question-rich-content')).toHaveAttribute('data-math-direction','rtl');await page.getByRole('button',{name:'إضافة السؤال QDR-002'}).click();await expect(page.getByText('v4')).toBeVisible();await page.screenshot({path:'test-results/assessment-desktop.png',fullPage:true})});
test('assessment center mobile keeps create and search reachable',async({page})=>{await mock(page);await page.setViewportSize({width:390,height:844});await page.goto('/admin-dashboard/assessments');await page.getByRole('button',{name:'اختبار جديد'}).click();await expect(page.getByRole('heading',{name:'إنشاء اختبار جديد'})).toBeVisible();await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الأسئلة',exact:true}).click();await expect(page.getByLabel('بحث بنك الأسئلة')).toBeVisible();await page.screenshot({path:'test-results/assessment-mobile.png',fullPage:true})});
test('mobile assistant leaves the question bank count visible',async({page})=>{
  await mock(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/admin-dashboard/assessments');
  await page.getByRole('button',{name:'اختبار جديد'}).click();
  await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الأسئلة',exact:true}).click();
  const count=page.getByTestId('assessment-bank-count');
  await count.scrollIntoViewIfNeeded();
  await count.evaluate(element=>{ const rect=element.getBoundingClientRect(); window.scrollBy(0,rect.top+rect.height/2-(window.innerHeight-52)); });
  const countBox=await count.boundingBox();
  const assistantBox=await page.getByRole('button',{name:'المساعد الذكي الصوتي'}).boundingBox();
  expect(countBox).not.toBeNull(); expect(assistantBox).not.toBeNull();
  const overlap=countBox!.x<assistantBox!.x+assistantBox!.width && countBox!.x+countBox!.width>assistantBox!.x && countBox!.y<assistantBox!.y+assistantBox!.height && countBox!.y+countBox!.height>assistantBox!.y;
  expect(overlap).toBe(false);
  await page.screenshot({path:'test-results/assessment-assistant-count-mobile.png'});
});
test('approved exam visibility retries without changing publication',async({page})=>{
  await mock(page);
  const approved={...detail,workflowStatus:'approved',isPublished:true,isVisible:true};
  let calls=0;
  await page.route('**/api/v1/assessments**',route=>{
    const url=new URL(route.request().url());
    if(route.request().method()==='GET'&&url.pathname==='/api/v1/assessments') return json(route,{items:[approved],page:1,limit:50,hasMore:false});
    if(url.pathname.endsWith('/visibility')){
      calls++;
      expect(route.request().postDataJSON()).toMatchObject({expectedRevision:2,isVisible:false});
      return calls===1 ? json(route,{message:'تعذر تغيير الظهور'},503) : json(route,{assessment:{...approved,isVisible:false,revision:3}});
    }
    return json(route,{assessment:approved});
  });
  await page.goto('/admin-dashboard/assessments');
  await page.getByRole('button',{name:'فتح / تعديل'}).click();
  await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الصلاحيات والنشر'}).click();
  const visible=page.getByLabel('إظهار الاختبار للطلاب');
  await expect(visible).toBeChecked();
  await visible.click();
  await expect(page.getByText('تعذر تغيير الظهور')).toBeVisible();
  await expect(visible).toBeChecked();
  await visible.click();
  await expect(visible).not.toBeChecked();
  await expect(page.getByText('تم إخفاء الاختبار عن الطلاب.')).toBeVisible();
  await expect(page.getByRole('button',{name:'إلغاء النشر',exact:true})).toBeVisible();
  await expect(page.getByText('تغيير الظهور يُحفظ فورًا ولا يغيّر حالة النشر.',{exact:false})).toBeVisible();
  expect(calls).toBe(2);
});
test('teacher never issues broad assessment list before exact taxonomy scope',async({page})=>{let lists=0;await mock(page,teacher);await page.route('**/api/v1/assessments**',r=>{const u=new URL(r.request().url());if(r.request().method()==='GET'&&u.pathname==='/api/v1/assessments'){lists++;return json(r,{items:[summary],page:1,limit:50,hasMore:false})}return json(r,{assessment:detail})});await page.goto('/admin-dashboard/assessments');await expect(page.getByText(/اختر المسار ثم المادة/)).toBeVisible();expect(lists).toBe(0);await page.getByLabel('المسار').selectOption('path-1');await page.getByLabel('المادة').selectOption('subject-1');await expect(page.getByText('محاكي القدرات الكمي')).toBeVisible();expect(lists).toBe(1)});

test('published platform exam warns about missing placement and confirms return-to-draft', async ({page})=>{
  await mock(page);
  const approved={...detail,workflowStatus:'approved',isPublished:true,isVisible:true,placementCount:0};
  let workflowCalls=0;
  await page.route('**/api/v1/assessments**',route=>{
    const url=new URL(route.request().url());
    if(route.request().method()==='GET'&&url.pathname==='/api/v1/assessments') return json(route,{items:[{...summary,workflowStatus:'approved',isPublished:true,isVisible:true,placementCount:0}],page:1,limit:50,hasMore:false});
    if(route.request().method()==='GET') return json(route,{assessment:approved});
    if(url.pathname.endsWith('/workflow')){workflowCalls++;return json(route,{assessment:{...approved,workflowStatus:'draft',isPublished:false,revision:3}})}
    return json(route,{assessment:approved});
  });
  await page.goto('/admin-dashboard/assessments');
  await expect(page.getByText('منشور بلا مكان ظهور مرئي لهذا الإصدار — قد لا يظهر للطلاب')).toBeVisible();
  await page.getByRole('button',{name:'فتح / تعديل'}).click();
  await expect(page.getByTestId('assessment-approved-edit-warning')).toContainText('الاختبار منشور وظاهر للطلاب.');
  await page.getByRole('button',{name:'إعادة للمسودة وإلغاء النشر'}).click();
  await page.getByTestId('confirm-dialog-cancel').click();
  await expect.poll(()=>workflowCalls).toBe(0);
  await page.getByRole('button',{name:'إعادة للمسودة وإلغاء النشر'}).click();
  await page.getByTestId('confirm-dialog-confirm').click();
  await expect.poll(()=>workflowCalls).toBe(1);
  await expect(page.getByTestId('assessment-approved-edit-warning')).toHaveCount(0);
});

test('diagnostic draft templates use exact scope and do not overwrite authored fields', async ({page}) => {
  await mock(page);
  await page.goto('/admin-dashboard/assessments');
  await page.getByRole('button', {name: 'اختبار جديد'}).click();
  const baseline = page.getByRole('button', {name: 'استخدام قالب القياس القبلي'});
  const followup = page.getByRole('button', {name: 'استخدام قالب القياس البعدي'});
  await expect(baseline).toBeDisabled();
  await page.getByLabel('مسار الاختبار').selectOption('path-1');
  await page.getByLabel('مادة الاختبار').selectOption('subject-1');
  await expect(baseline).toBeEnabled();
  await baseline.click();
  await expect(page.getByPlaceholder(/الاختبار المحاكي الشامل/)).toHaveValue('قياس قبلي — الكمي');
  await expect(page.getByPlaceholder(/تعليمات موجهة للطالب/)).toHaveValue(/ليس درجة رسمية/);
  await expect(followup).toBeDisabled();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({width, height: 900});
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path: `test-results/diagnostic-template-${width}.png`, fullPage: true});
  }
});

test('bank stem summaries retain separate diagrams, hide duplicated embedded stems and never fetch details', async ({page}) => {
  await mock(page);
  await page.setViewportSize({width:390,height:844});
  const bankPath={id:'path-1',code:'NAFES',name:'نافس',description:'',sortOrder:1};
  await page.route('**/api/v1/taxonomy/bootstrap**',r=>json(r,{...taxonomy,paths:[bankPath]}));
  const pixel='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const detailRequests:string[]=[];
  const base={currentVersion:4,pathId:'path-1',subjectId:'subject-1',workflowStatus:'approved',type:'mcq',imageAssetId:'asset-1',difficulty:'easy',imageUrl:pixel,learnerPresentation:{mathDirection:'rtl'},correctOptionIndex:1,explanation:'PRIVATE-KEY-MARKER'};
  await page.route('**/api/v1/questions**',r=>{
    if (new URL(r.request().url()).pathname==='/api/v1/questions/collections') return json(r,{items:[]});
    if (new URL(r.request().url()).pathname!=='/api/v1/questions') { detailRequests.push(new URL(r.request().url()).pathname); return json(r,{},404); }
    return json(r,{items:[{...base,id:'q-2',questionCode:'STEM-001',text:'سؤال الرسم $2+3$',optionsEmbeddedInImage:false},
      {...base,id:'q-3',questionCode:'STEM-002',text:'DUPLICATE-STEM-MARKER',optionsEmbeddedInImage:true},
      {...base,id:'q-4',questionCode:'STEM-003',text:'STEM-WITHOUT-RESOLVED-ART',imageUrl:'',optionsEmbeddedInImage:true}],page:1,limit:50,hasMore:false});
  });
  let mediaLookups=0;
  await page.route('**/api/v1/media/assets/**',r=>{mediaLookups++;return json(r,{},404)});
  await page.goto('/admin-dashboard/assessments');
  await page.getByRole('button',{name:'فتح / تعديل'}).click();
  await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الأسئلة',exact:true}).click();
  const separate=page.locator('article').filter({hasText:'STEM-001'});
  await expect(separate.locator('.question-rich-content')).toHaveAttribute('data-math-direction','rtl');
  await expect(separate.getByRole('img')).toHaveCount(1);
  const embedded=page.locator('article').filter({hasText:'STEM-002'});
  await expect(embedded.getByRole('img')).toHaveCount(1);
  await expect(embedded.getByText('DUPLICATE-STEM-MARKER')).toHaveCount(0);
  // Do not hide the only available text when a list row does not provide an image URL.
  await expect(page.getByText('STEM-WITHOUT-RESOLVED-ART')).toBeVisible();
  await expect(page.getByText('PRIVATE-KEY-MARKER')).toHaveCount(0);
  await page.getByRole('button',{name:'إضافة السؤال STEM-001'}).click();
  await expect(page.getByText('v4')).toBeVisible();
  expect(detailRequests).toEqual([]);
  expect(mediaLookups).toBe(0);
});

test('picker preserves explicit English presentation for an unknown coded path with an Arabic display name',async({page})=>{
  await mock(page);
  await page.route('**/api/v1/taxonomy/bootstrap**',r=>json(r,{...taxonomy,paths:[{...taxonomy.paths[0],code:'GAT',name:'القدرات'}]}));
  await page.route('**/api/v1/questions**',r=>new URL(r.request().url()).pathname==='/api/v1/questions/collections'?json(r,{items:[]}):json(r,{items:[{id:'q-2',questionCode:'GAT-EN-001',currentVersion:4,pathId:'path-1',pathCode:'GAT',subjectId:'subject-1',workflowStatus:'approved',type:'mcq',text:'$\\frac{1}{2}$',imageAssetId:'',difficulty:'easy',learnerPresentation:{optionLabelStyle:'latin',mathDirection:'ltr'}}],page:1,limit:50,hasMore:false}));
  await page.goto('/admin-dashboard/assessments');
  await page.getByRole('button',{name:'فتح / تعديل'}).click();
  await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الأسئلة',exact:true}).click();
  await expect(page.locator('article').filter({hasText:'GAT-EN-001'}).locator('.question-rich-content')).toHaveAttribute('data-math-direction','ltr');
});
