import { expect, test, type Page, type Route } from '@playwright/test';

const teacher = {
  id: 'teacher-1',
  email: 'teacher@example.com',
  name: 'معلم الرياضيات',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'teacher',
  roles: ['teacher'],
};

const schools = [
  {
    schoolId: 'school-a',
    schoolName: 'مدرسة ألف',
    source: 'membership',
    assignments: [
      {
        assignmentId: 'assign-a',
        classId: 'class-a',
        className: 'الأول ألف',
        subjectId: 'math-a',
        studentCount: 14,
      },
    ],
  },
];

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

async function setupBaseTeacherRoutes(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user: teacher }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-teacher' }));
  await page.route('**/api/v1/schools/teacher-workspace', (route) =>
    json(route, {
      personas: { platformTrainer: false, schoolTeacher: true },
      schools,
    }),
  );
  await page.route('**/api/v1/schools/school-a/roster*', (route) =>
    json(route, { members: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 1 } }),
  );
  await page.route('**/api/v1/assessments*', (route) => json(route, { items: [] }));
  await page.route('**/api/v1/classroom/teacher/sessions*', (route) => json(route, { sessions: [] }));
}

test('teacher prepared questions renders honest empty and failed states without hardcoded fallback or tpl-1/tpl-2', async ({ page }) => {
  await setupBaseTeacherRoutes(page);
  let failQuestions = true;
  await page.route('**/api/v1/classroom/questions*', (route) =>
    failQuestions
      ? json(route, { message: 'خدمة بنك أسئلة الفصل غير متاحة' }, 503)
      : json(route, { items: [], page: 1, limit: 40, hasMore: false }),
  );
  await page.route('**/api/v1/questions/classroom-templates?*', (route) =>
    json(route, { templates: [] }),
  );

  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=prepared-questions');
  await expect(page.getByText('بنك التحضير المسبق وحزم التحدي الصفية')).toBeVisible();
  await expect(page.getByText('حزمة افتتاحية الحصة')).toHaveCount(0);
  await expect(page.getByText('إذا كان س + ص = 8')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('خدمة بنك أسئلة الفصل غير متاحة');

  failQuestions = false;
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('لا توجد أسئلة معتمدة متاحة تطابق البحث حالياً.')).toBeVisible();
  await expect(page.getByText('إذا كان س + ص = 8')).toHaveCount(0);
});

test('teacher creates, applies, previews real options, and deletes server-backed prepared templates across reload at 390/820/1440 RTL', async ({ page }) => {
  await setupBaseTeacherRoutes(page);
  const questionId1 = '01950000-0000-7000-8000-000000000101';
  const questionId2 = '01950000-0000-7000-8000-000000000102';
  let templates: Array<{
    id: string;
    schoolId: string;
    teacherId: string;
    title: string;
    questionIds: string[];
    challengeIds: string[];
    createdAt: string;
    updatedAt: string;
  }> = [];

  await page.route('**/api/v1/classroom/questions*', (route) =>
    json(route, {
      items: [
        {
          id: questionId1,
          version: 1,
          questionType: 'mcq',
          text: 'ما ناتج ضرب 12 في 15؟',
          difficulty: 'medium',
        },
        {
          id: questionId2,
          version: 2,
          questionType: 'mcq',
          text: 'إذا كان محيط مربع 36 سم فما طول ضلعه؟',
          difficulty: 'easy',
        },
      ],
      page: 1,
      limit: 40,
      hasMore: false,
    }),
  );

  await page.route(`**/api/v1/questions/${questionId1}/staff`, (route) =>
    json(route, { message: 'Forbidden' }, 403),
  );
  await page.route(`**/api/v1/questions/${questionId1}`, (route) =>
    json(route, {
      question: {
        id: questionId1,
        questionCode: 'Q-REAL-101',
        version: 1,
        pathId: 'path-1',
        subjectId: 'math-a',
        type: 'mcq',
        text: 'ما ناتج ضرب 12 في 15؟',
        imageAssetId: '',
        imageUrl: '',
        imageAlt: '',
        optionsEmbeddedInImage: false,
        videoUrl: '',
        difficulty: 'medium',
        examType: 'qudrat',
        embeddedOptionTexts: [],
        options: [
          { index: 0, text: '150', assetId: '' },
          { index: 1, text: '180', assetId: '' },
          { index: 2, text: '195', assetId: '' },
          { index: 3, text: '210', assetId: '' },
        ],
        skillLinks: [],
      },
    }),
  );

  await page.route(url => /^[/]api[/]v1[/]questions[/]classroom-templates(?:[/][^/]+)?$/.test(url.pathname), async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      return json(route, { templates });
    }
    if (req.method() === 'POST') {
      expect(req.headers()['x-csrf-token']).toBe('csrf-teacher');
      const body = req.postDataJSON();
      const created = {
        id: 'tpl-server-1',
        schoolId: body.schoolId,
        teacherId: teacher.id,
        title: body.title,
        questionIds: body.questionIds,
        challengeIds: body.challengeIds,
        createdAt: '2026-11-27T12:00:00Z',
        updatedAt: '2026-11-27T12:00:00Z',
      };
      templates = [created, ...templates];
      return json(route, { template: created }, 201);
    }
    if (req.method() === 'DELETE') {
      expect(req.headers()['x-csrf-token']).toBe('csrf-teacher');
      const id = req.url().split('/').pop() || '';
      templates = templates.filter((t) => t.id !== id);
      return json(route, { deleted: true });
    }
    return route.fallback();
  });

  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=prepared-questions');
  await expect(page.getByText('ما ناتج ضرب 12 في 15؟')).toBeVisible();

  // Preview real options from API (not hardcoded الخيار الأول / ج) الخيار الصحيح)
  await page.getByRole('button', { name: /معاينة السؤال ما ناتج ضرب 12 في 15/ }).click();
  const options = page.getByRole('group', { name:'الاختيارات' });
  await expect(options.getByText('أ)', {exact:true})).toBeVisible();
  await expect(options.getByText('150', {exact:true})).toBeVisible();
  await expect(options.getByText('ب)', {exact:true})).toBeVisible();
  await expect(options.getByText('180', {exact:true})).toBeVisible();
  await expect(options.locator('[data-correct-answer=true]')).toHaveCount(0);
  await expect(page.getByText('ج) الخيار الصحيح (المعتمد)')).toHaveCount(0);
  await page.getByRole('button', { name: 'إغلاق المعاينة' }).click();

  // Select question & mark as challenge, then save template to server
  await page.getByText('ما ناتج ضرب 12 في 15؟').click();
  await page.getByRole('button', { name: 'تعيين كتحدي' }).click();
  await page.getByRole('button', { name: /حفظ كحزمة تحضير \(1\)/ }).click();
  await page.getByPlaceholder(/حزمة مراجعة المتتابعات/).fill('حزمة الضرب السريع الخادمية');
  await page.getByRole('button', { name: 'حفظ الحزمة' }).click();
  await expect(page.getByText('حزمة الضرب السريع الخادمية', { exact: true })).toBeVisible();

  // Verify persistence across reload and no localStorage copy
  const localKeys = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.includes('teacher:templates')),
  );
  expect(localKeys).toEqual([]);

  await page.reload();
  await expect(page.getByText('حزمة الضرب السريع الخادمية', { exact: true })).toBeVisible();

  // Apply template
  await page.getByRole('button', { name: 'تحديد الأسئلة' }).click();
  await expect(page.getByRole('button', { name: /حفظ كحزمة تحضير \(1\)/ })).toBeEnabled();

  // RTL overflow check across 390, 820, 1440
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }

  // Delete template and confirm persistence across reload
  await page.getByRole('button', { name: 'حذف حزمة حزمة الضرب السريع الخادمية' }).click();
  await expect(page.getByText('حزمة الضرب السريع الخادمية', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('حزمة الضرب السريع الخادمية', { exact: true })).toHaveCount(0);
});

test('prepared launch pins the saved question order and retries the same session', async ({ page }) => {
  await setupBaseTeacherRoutes(page);
  const questionIds = [
    '01950000-0000-7000-8000-000000000102',
    '01950000-0000-7000-8000-000000000101',
  ];
  await page.route('**/api/v1/classroom/questions?*', route => json(route, { items: [] }));
  await page.route('**/api/v1/questions/classroom-templates?*', route => json(route, {
    templates: [{id:'saved-1',schoolId:'school-a',teacherId:teacher.id,title:'حزمة إطلاق',questionIds,
      challengeIds:[questionIds[0]],createdAt:'2026-11-28T12:00:00Z',updatedAt:'2026-11-28T12:00:00Z'}],
  }));
  let creates = 0;
  let starts = 0;
  await page.route('**/api/v1/classroom/sessions', route => {
    creates++;
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-teacher');
    expect(route.request().postDataJSON()).toMatchObject({
      schoolId:'school-a', classId:'class-a', subjectId:'math-a', questionIds, publishedMode:'batch',
      challengeQuestionIds:[questionIds[0]], challengeDurationSeconds:30,
    });
    return json(route, {session:{id:'prepared-session',revision:7},pin:'123456'}, 201);
  });
  await page.route('**/api/v1/classroom/sessions/prepared-session/start', route => {
    starts++;
    expect(route.request().postDataJSON()).toEqual({expectedRevision:7});
    return starts === 1 ? json(route, {message:'تعذر بدء الحصة مؤقتًا'}, 503)
      : json(route, {session:{id:'prepared-session',revision:8,status:'live'}});
  });
  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=prepared-questions');
  await page.getByRole('button',{name:'تحديد الأسئلة'}).click();
  await page.getByRole('button',{name:/إطلاق الحزمة للفصل/}).click();
  await expect(page.getByText('أسئلة الحزمة بالترتيب المحفوظ', {exact:false})).toBeVisible();
  await page.getByLabel('مدة تحدي السؤال').selectOption('30');
  await page.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
  await expect(page.getByRole('alert')).toContainText('تم إنشاء الحصة');
  await page.getByRole('button',{name:'إعادة محاولة بدء الحصة'}).click();
  await expect(page).toHaveURL(/\/school-teacher-dashboard\/classroom\?schoolId=school-a&assignmentId=assign-a&sessionId=prepared-session/);
  expect(creates).toBe(1);
  expect(starts).toBe(2);
});

test('prepared preview pins the approved listed revision and uses shared Arabic math without showing another revision', async ({ page }) => {
  await setupBaseTeacherRoutes(page);
  const questionId = '01950000-0000-7000-8000-000000000103';
  let publishedVersion = 2;
  await page.route('**/api/v1/classroom/questions*', route => json(route, { items: [
    {id:questionId,version:2,questionType:'mcq',text:'مسألة معدة',difficulty:'medium'},
  ],page:1,limit:40,hasMore:false}));
  await page.route('**/api/v1/questions/classroom-templates?*', route => json(route, {templates:[]}));
  // A staff response may legitimately show a newer revision. It is not the approved listed version.
  await page.route(`**/api/v1/questions/${questionId}/staff`, route => json(route, {question:{
    id:questionId,questionCode:'Q-PREP',currentVersion:3,workflowStatus:'draft',subjectId:'math-a',pathCode:'QDR',
    version:{version:3,text:'مسودة أحدث',correctOptionIndex:1,explanation:'شرح المسودة'},
    options:[{index:0,text:'draft A',assetId:''},{index:1,text:'draft B',assetId:''}],
  }}));
  await page.route(`**/api/v1/questions/${questionId}`, route => json(route,{question:{
    id:questionId,questionCode:'Q-PREP',version:publishedVersion,subjectId:'math-a',pathCode:'QDR',
    text:'أوجد $\\frac{1}{2}$',passage:'اقرأ المعطى',imageAssetId:'',imageUrl:'',
    optionsEmbeddedInImage:false,difficulty:'medium',options:[{index:0,text:'$\\sqrt{17}$',assetId:''},{index:1,text:'27',assetId:''}],
  }}));
  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=prepared-questions');
  const preview=page.getByRole('button',{name:/معاينة السؤال مسألة معدة/});
  await preview.click();
  await expect(page.getByText('الإصدار 2',{exact:true})).toBeVisible();
  await expect(page.getByText('المعرف: Q-PREP · الإصدار 2',{exact:true})).toBeVisible();
  await expect(page.getByText('اقرأ المعطى',{exact:true})).toBeVisible();
  const content=page.getByTestId('question-display-content');
  await expect(content.locator('.almeaa-rtl-frac')).toBeVisible();
  await expect(content.locator('.almeaa-rtl-sqrt')).toBeVisible();
  await expect(content).toContainText('٢٧');
  await expect(page.getByText('مسودة أحدث',{exact:true})).toHaveCount(0);
  await expect(page.getByText('شرح المسودة',{exact:false})).toHaveCount(0);
  await page.getByRole('button',{name:'إغلاق المعاينة'}).click();
  publishedVersion=4;
  await preview.click();
  await expect(page.getByRole('alert')).toContainText('تغيّر إصدار السؤال');
  await expect(page.getByTestId('question-display-content')).toHaveCount(0);
});

test('prepared preview only exposes the answer in the exact authorized staff revision and does not mask service errors', async ({ page }) => {
  await setupBaseTeacherRoutes(page);
  const id = '01950000-0000-7000-8000-000000000104';
  let staffDown = false, publicRequests = 0;
  await page.route('**/api/v1/classroom/questions*', route => json(route, {items:[{id,version:1,questionType:'mcq',text:'مسألة مصححة',difficulty:'medium'}],page:1,limit:40,hasMore:false}));
  await page.route('**/api/v1/questions/classroom-templates?*', route => json(route,{templates:[]}));
  await page.route(`**/api/v1/questions/${id}/staff`, route => staffDown ? json(route,{message:'تعذر الاتصال بالخدمة'},503) : json(route,{question:{
    id,questionCode:'Q-PREP-1',currentVersion:1,workflowStatus:'approved',subjectId:'math-a',pathCode:'TAH',
    version:{version:1,text:'Find $\\sqrt{x}$',correctOptionIndex:1,explanation:'Use $x^2$',difficulty:'medium',optionsEmbeddedInImage:false,sourceMeta:{passage:'Read carefully'}},
    options:[{index:0,text:'$x$',assetId:''},{index:1,text:'$x^2$',assetId:''}],
  }}));
  await page.route(`**/api/v1/questions/${id}`, route => {publicRequests++;return json(route,{question:{id,version:1,subjectId:'math-a',text:'unexpected fallback',options:[]}});});
  await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=prepared-questions');
  const button=page.getByRole('button',{name:/معاينة السؤال مسألة مصححة/});
  await button.click();
  const content=page.getByTestId('question-display-content');
  await expect(content.getByText('Read carefully',{exact:true})).toBeVisible();
  await expect(content.getByRole('group',{name:'الاختيارات'})).toHaveAttribute('data-choice-direction','ltr');
  await expect(content.locator('[data-correct-answer=true]')).toHaveCount(1);
  await expect(content.locator('[data-correct-answer=true]')).toContainText('B)');
  await expect(page.getByRole('dialog').locator('.question-rich-content .katex').first()).toBeVisible();
  await page.getByRole('button',{name:'إغلاق المعاينة'}).click();
  staffDown = true;
  await button.click();
  await expect(page.getByRole('alert')).toContainText('تعذر الاتصال بالخدمة');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(publicRequests).toBe(0);
});

test('quick classroom launch never creates a session with sample questions when the approved bank is empty or unavailable',async({page})=>{
 await setupBaseTeacherRoutes(page);
 let unavailable=false,creates=0;
 await page.route('**/api/v1/classroom/questions*',route=>unavailable?json(route,{message:'خدمة بنك الأسئلة غير متاحة'},503):json(route,{items:[],page:1,limit:1,hasMore:false}));
 await page.route('**/api/v1/classroom/sessions',route=>{if(route.request().method()==='POST')creates++;return json(route,{message:'test rejects unexpected create'},400)});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=smart-classroom');
 await page.getByRole('button',{name:/إطلاق حصة الآن/}).click();
 const modal=page.getByRole('dialog',{name:'إعداد وإطلاق الحصة الذكية'});
 await modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
 await expect(modal.getByRole('alert')).toBeVisible();
 expect(creates).toBe(0);
 await expect(modal.getByRole('alert')).toContainText('لا توجد أسئلة معتمدة');
 unavailable=true;
 await modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
 await expect(modal.getByRole('alert')).toContainText('خدمة بنك الأسئلة غير متاحة');
 expect(creates).toBe(0);
});

test('quick launch keeps the exact assignment for two subjects in the same class',async({page})=>{
 await setupBaseTeacherRoutes(page);
 const assignments=[{...schools[0].assignments[0],subjectName:'الرياضيات'},{...schools[0].assignments[0],assignmentId:'assign-english',subjectId:'english-a',subjectName:'اللغة الإنجليزية'}];
 await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{personas:{platformTrainer:false,schoolTeacher:true},schools:[{...schools[0],assignments}]}));
 let bankSubject='',createdSubject='';
 await page.route('**/api/v1/classroom/questions*',route=>{
   bankSubject=new URL(route.request().url()).searchParams.get('subjectId')||'';
   return json(route,{items:[{id:'01950000-0000-7000-8000-000000000201',version:1,questionType:'mcq',text:'Approved fixture'}],page:1,limit:1,hasMore:false});
 });
 await page.route('**/api/v1/classroom/sessions',route=>{createdSubject=route.request().postDataJSON().subjectId;return json(route,{message:'local fixture stop after scope proof'},400)});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=smart-classroom');
 await page.getByRole('button',{name:'إطلاق الحصة',exact:true}).nth(1).click();
 const modal=page.getByRole('dialog',{name:'إعداد وإطلاق الحصة الذكية'});
 await modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
 await expect(modal.getByRole('alert')).toContainText('local fixture stop after scope proof');
 expect(bankSubject).toBe('english-a');
 expect(createdSubject).toBe('english-a');
});

test('quick challenge retries the same created session and pins the timer until publish',async({page})=>{
 await setupBaseTeacherRoutes(page);
 const questionId='01950000-0000-7000-8000-000000000201';
 let creates=0,starts=0,competitionCalls=0,questionReads=0;
 await page.route('**/api/v1/classroom/questions*',route=>{
   questionReads++;
   expect(new URL(route.request().url()).searchParams.get('subjectId')).toBe('math-a');
   return json(route,{items:[{id:questionId,version:2,questionType:'mcq',text:'Approved fixture'}],page:1,limit:1,hasMore:false});
 });
 await page.route('**/api/v1/classroom/sessions',route=>{
   creates++;
   expect(route.request().postDataJSON()).toMatchObject({schoolId:'school-a',classId:'class-a',subjectId:'math-a',questionIds:[questionId],challengeQuestionIds:[questionId],challengeDurationSeconds:45,publishedMode:'single'});
   return json(route,{session:{id:'quick-session',revision:9},pin:'123456'},201);
 });
 await page.route('**/api/v1/classroom/sessions/quick-session/start',route=>{
   starts++;
   expect(route.request().postDataJSON()).toEqual({expectedRevision:9});
   return starts===1?json(route,{message:'start temporarily unavailable'},503):json(route,{session:{id:'quick-session',revision:10,status:'live'}});
 });
 await page.route('**/api/v1/classroom/sessions/quick-session/competition/configure',route=>{competitionCalls++;return json(route,{message:'unexpected batch timer'},400)});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=smart-classroom');
 await page.getByRole('button',{name:/إطلاق حصة الآن/}).click();
 const modal=page.getByRole('dialog',{name:'إعداد وإطلاق الحصة الذكية'});
 await modal.getByRole('button',{name:'45 ثانية'}).click();
 await modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
 await expect(modal.getByRole('alert')).toContainText('تم إنشاء الحصة');
 await expect(modal.getByLabel('الفصل والمادة المستهدفان')).toBeDisabled();
 await expect(modal.getByRole('button',{name:'فتح الحصة الموجودة'})).toBeVisible();
 await modal.getByRole('button',{name:'إعادة محاولة بدء الحصة'}).click();
 await expect(page).toHaveURL(/schoolId=school-a&assignmentId=assign-a&sessionId=quick-session/);
 expect(creates).toBe(1);expect(starts).toBe(2);expect(questionReads).toBe(1);expect(competitionCalls).toBe(0);
});

test('free classroom can intentionally start with no questions and no bank request',async({page})=>{
 await setupBaseTeacherRoutes(page);
 let bankReads=0,creates=0;
 await page.route('**/api/v1/classroom/questions*',route=>{bankReads++;return json(route,{message:'unneeded bank'},503)});
 await page.route('**/api/v1/classroom/sessions',route=>{
   creates++;expect(route.request().postDataJSON()).toMatchObject({schoolId:'school-a',classId:'class-a',subjectId:'math-a',questionIds:[]});
   expect(route.request().postDataJSON().challengeQuestionIds).toBeUndefined();
   return json(route,{session:{id:'free-session',revision:1},pin:'112233'},201);
 });
 await page.route('**/api/v1/classroom/sessions/free-session/start',route=>json(route,{session:{id:'free-session',revision:2,status:'live'}}));
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=smart-classroom');
 await page.getByRole('button',{name:/إطلاق حصة الآن/}).click();
 const modal=page.getByRole('dialog',{name:'إعداد وإطلاق الحصة الذكية'});
 await modal.getByRole('button',{name:/حصة حرة فورية/}).click();
 await modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
 await expect(page).toHaveURL(/schoolId=school-a&assignmentId=assign-a&sessionId=free-session/);
 expect(creates).toBe(1);expect(bankReads).toBe(0);
});

test('uncertain create does not invite an automatic duplicate session',async({page})=>{
 await setupBaseTeacherRoutes(page);
 let creates=0;
 await page.route('**/api/v1/classroom/questions*',route=>json(route,{items:[{id:'01950000-0000-7000-8000-000000000201',version:1,questionType:'mcq',text:'Approved fixture'}],page:1,limit:1,hasMore:false}));
 await page.route('**/api/v1/classroom/sessions',route=>{creates++;return json(route,{message:'local uncertain create'},503)});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=smart-classroom');
 await page.getByRole('button',{name:/إطلاق حصة الآن/}).click();
 const modal=page.getByRole('dialog',{name:'إعداد وإطلاق الحصة الذكية'});
 await modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/}).click();
 await expect(modal.getByRole('alert')).toContainText('تعذر تأكيد إنشاء الحصة');
 await expect(modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/})).toBeDisabled();
 await expect(modal.getByRole('button',{name:'إغلاق مجدول الحصة'})).toBeDisabled();
 await page.reload();
 await page.getByRole('button',{name:/إطلاق حصة الآن/}).click();
 await expect(modal.getByRole('alert')).toContainText('محاولة إنشاء سابقة');
 await expect(modal.getByRole('button',{name:/إطلاق الحصة الذكية الآن/})).toBeDisabled();
 await modal.getByRole('button',{name:'فتح مساحة التكليف للتحقق'}).click();
 await expect(page).toHaveURL(/schoolId=school-a&assignmentId=assign-a/);
 expect(creates).toBe(1);
});
