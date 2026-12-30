import { expect, test, type Page, type Route } from '@playwright/test';

const schoolAdmin = {
  id: 'director-1',
  email: 'director@example.com',
  name: 'مدير المدرسة',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'school_admin',
  roles: ['school_admin'],
};
const supervisor = {
  id: 'supervisor-1',
  email: 'supervisor@example.com',
  name: 'المشرف',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'supervisor',
  roles: ['supervisor'],
};
const student = {
  id: 'student-1',
  email: 'student@example.com',
  name: 'الطالب',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'student',
  roles: ['student'],
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function auth(page: Page, user: typeof schoolAdmin | typeof supervisor | typeof student) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-intervention' }));
}

const taxonomy = {
  paths: [{ id: 'path-1', code: 'QDR', name: 'القدرات', description: '', sortOrder: 1 }],
  subjects: [{ id: 'subject-1', pathId: 'path-1', code: 'QNT', name: 'الكمي', sortOrder: 1 }],
  skills: [{ id: 'skill-1', subjectId: 'subject-1', parentSkillId: '', code: 'RATIO', name: 'النسبة', description: '', kind: 'main', sortOrder: 1 }],
};

const baseIntervention = {
  id: 'intervention-1',
  schoolId: 'school-1',
  classId: 'class-1',
  studentId: 'student-1',
  studentName: 'طالب مستهدف',
  pathId: 'path-1',
  subjectId: 'subject-1',
  skillId: 'skill-1',
  actionType: 'study_plan',
  studyPlanId: 'plan-school-1',
  status: 'active',
  assignedBy: 'director-1',
  followUpAt: null,
  remediationThreshold: 65,
  minimumEvidence: 3,
  baseline: { evidenceCount: 5, correct: 2, accuracy: 40, measuredAt: '2026-09-26T09:00:00Z' },
  outcome: null,
  createdAt: '2026-09-26T09:00:00Z',
  updatedAt: '2026-09-26T09:00:00Z',
};

async function staffFoundation(page: Page, user: typeof schoolAdmin | typeof supervisor) {
  await auth(page, user);
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', (route) => json(route, taxonomy));
  await page.route('**/api/v1/schools/context', (route) =>
    json(route, {
      contexts: [{
        schoolId: 'school-1',
        schoolName: 'مدرسة المئة',
        role: user.role,
        permissions: user.role === 'school_admin'
          ? ['SCHOOL_INTERVENTIONS_VIEW', 'SCHOOL_INTERVENTIONS_MANAGE','SCHOOL_STUDENTS_VIEW']
          : [],
        modules:['SCHOOL_CORE','INTERVENTION_CENTER'],
        source: 'membership',
      }],
    }),
  );
  await page.route('**/api/v1/schools/school-1/classes?**', (route) =>
    json(route, {
      classes: [{ id: 'class-1', schoolId: 'school-1', code: '1A', name: 'الأول أ', status: 'active' }],
      pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
    }),
  );
  await page.route('**/api/v1/schools/school-1/roster?**', (route) =>
    json(route, {
      members: [{
        userId: 'student-1',
        name: 'طالب مستهدف',
        email: 'student@example.com',
        status: 'active',
        roles: ['student'],
        classIds: ['class-1'],
      }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
  );
}

test('school director creates intervention, measures outcome and completes it', async ({ page }) => {
  await staffFoundation(page, schoolAdmin);
  let rows: any[] = [];
  let createCalls = 0;
  let measureCalls = 0;
  let patchCalls = 0;

  await page.route('**/api/v1/interventions/staff/intervention-1/measure', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');
    expect(JSON.parse(route.request().postData() || '{}').expectedUpdatedAt).toBe('2026-09-26T09:00:00Z');
    measureCalls += 1;
    const measured = {
      ...rows[0],
      outcome: { evidenceCount: 4, correct: 3, accuracy: 75, measuredAt: '2026-09-28T09:00:00Z' },
      updatedAt: '2026-09-28T09:00:00Z',
    };
    rows = [measured];
    return json(route, {
      outcome: { intervention: measured, confidence: 'measured', delta: 35, thresholdMet: true },
    });
  });

  await page.route('**/api/v1/interventions/staff/intervention-1', async (route) => {
    expect(route.request().method()).toBe('PATCH');
    const body = JSON.parse(route.request().postData() || '{}');
    expect(body.status).toBe('completed');
    expect(body.expectedUpdatedAt).toBe('2026-09-28T09:30:00Z');
    patchCalls += 1;
    rows = [{ ...rows[0], status: 'completed', updatedAt: '2026-09-28T10:00:00Z' }];
    return json(route, { intervention: rows[0] });
  });

  await page.route('**/api/v1/interventions/staff**', async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname !== '/api/v1/interventions/staff') {
      return route.fallback();
    }
    if (request.method() === 'GET') {
      const url = new URL(request.url());
      expect(url.searchParams.get('schoolId')).toBe('school-1');
      expect(url.searchParams.get('classId')).toBe('class-1');
      expect(url.searchParams.get('limit')).toBe('50');
      return json(route, { items: rows, page: 1, limit: 50, hasMore: false });
    }
    expect(request.method()).toBe('POST');
    expect(request.headers()['x-csrf-token']).toBe('csrf-intervention');
    const body = JSON.parse(request.postData() || '{}');
    expect(body).toMatchObject({
      schoolId: 'school-1',
      classId: 'class-1',
      studentId: 'student-1',
      pathId: 'path-1',
      subjectId: 'subject-1',
      skillId: 'skill-1',
      remediationThreshold: 65,
      minimumEvidence: 3,
    });
    createCalls += 1;
    rows = [baseIntervention];
    return json(route, { intervention: baseIntervention }, 201);
  });

  await page.goto('/school-director-dashboard/interventions');
  await expect(page.getByRole('heading', { name: 'التدخلات والخطط العلاجية' })).toBeVisible();
  await page.getByLabel('الطالب',{exact:true}).selectOption('student-1');
  await page.getByLabel('مادة التدخل').selectOption('subject-1');
  await page.getByLabel('مهارة التدخل').selectOption('skill-1');
  await page.getByRole('button', { name: 'إنشاء خطة علاج' }).click();
  await expect.poll(() => createCalls).toBe(1);
  await expect(page.getByText('دقة الإجابات قبل التدخل: 40.0% (5 أدلة)')).toBeVisible();

  await page.getByRole('button', { name: 'قياس النتيجة' }).click();
  await expect.poll(() => measureCalls).toBe(1);
  await expect(page.getByText(/فرق وصفي 35.0 نقطة/)).toBeVisible();
  // Another authorized staff member has saved a newer observation.
  rows = [{ ...rows[0], outcome: { evidenceCount: 5, correct: 3, accuracy: 60, measuredAt: '2026-09-28T09:30:00Z' }, updatedAt: '2026-09-28T09:30:00Z' }];
  await page.getByRole('button', { name: 'تحديث', exact: true }).click();
  await expect(page.getByText(/فرق وصفي 20.0 نقطة/)).toBeVisible();
  await expect(page.getByText(/فرق وصفي 35.0 نقطة/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/فرق وصفي 20.0 نقطة/)).toBeVisible();

  await page.getByRole('button', { name: 'إكمال' }).click();
  await expect.poll(() => patchCalls).toBe(1);
});

test('class scoped supervisor sends only exact class intervention reads', async ({ page }) => {
  await staffFoundation(page, supervisor);
  let reads = 0;
  await page.route('**/api/v1/interventions/staff?**', (route) => {
    const url = new URL(route.request().url());
    expect(url.searchParams.get('schoolId')).toBe('school-1');
    expect(url.searchParams.get('classId')).toBe('class-1');
    reads += 1;
    return json(route, { items: [baseIntervention], page: 1, limit: 50, hasMore: false });
  });

  await page.goto('/supervisor-dashboard/interventions');
  await expect(page.getByRole('heading', { name: 'التدخلات والخطط العلاجية' })).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(0);
  await expect(page.locator('article').getByText('النسبة', { exact: true })).toBeVisible();
  await expect(page.locator('article').getByText('قيد المتابعة', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'حالة التدخل' })).toHaveValue('active');
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('main[dir="rtl"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await test.info().attach('school-interventions-' + width, {
      body: await page.screenshot(), contentType: 'image/png',
    });
  }
});

test('mobile student sees school intervention linked to generated study plan', async ({ page }) => {
  await auth(page, student);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', (route) =>
    json(route, { paths: taxonomy.paths, subjects: taxonomy.subjects }),
  );
  await page.route('**/api/v1/interventions/mine?**', (route) =>
    json(route, { items: [{ ...baseIntervention, skillName: 'النسبة' }], page: 1, limit: 20, hasMore: false }),
  );

  const plan = {
    id: 'plan-school-1',
    studentId: 'student-1',
    name: 'خطة علاج النسبة من المدرسة',
    pathId: 'path-1',
    subjectIds: ['subject-1'],
    courseIds: [],
    startDate: '2026-09-26',
    endDate: '2026-10-09',
    skipCompletedQuizzes: true,
    offDays: [],
    dailyMinutes: 30,
    preferredStartTime: '17:00',
    status: 'active',
    itemCount: 0,
    createdAt: '2026-09-26T09:00:00Z',
    updatedAt: '2026-09-26T09:00:00Z',
    items: [],
  };
  const personalPlan = { ...plan, id: 'plan-personal', name: 'خطتي الشخصية' };
  await page.route('**/api/v1/study-plans/plan-school-1', (route) =>
    json(route, { plan: { ...plan, courseIds: null, offDays: null, items: null } }),
  );
  await page.route('**/api/v1/study-plans/plan-personal', (route) => json(route, { plan: personalPlan }));
  await page.route(url => url.pathname === '/api/v1/study-plans', (route) =>
    json(route, {
      items: [{
        id: personalPlan.id,
        studentId: plan.studentId,
        name: personalPlan.name,
        pathId: plan.pathId,
        startDate: plan.startDate,
        endDate: plan.endDate,
        skipCompletedQuizzes: plan.skipCompletedQuizzes,
        dailyMinutes: plan.dailyMinutes,
        preferredStartTime: plan.preferredStartTime,
        status: plan.status,
        itemCount: 0,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      }],
      page: 1,
      limit: 20,
      hasMore: false,
    }),
  );

  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'خططي' })).toBeVisible();
  await expect(page.getByText('خطط علاج المدرسة')).toBeVisible();
  await expect(page.getByText('النسبة', { exact: true })).toBeVisible();
  await expect(page.getByText('قيد المتابعة', { exact: true })).toBeVisible();
  await expect(page.getByText(/دقة الإجابات قبل الخطة.*40/)).toBeVisible();
  await expect(page.getByText(personalPlan.name, { exact: true }).first()).toBeVisible();
  await page.getByRole('link', { name: 'فتح خطة العلاج' }).click();
  await expect(page).toHaveURL(/\/plan\?planId=plan-school-1$/);
  await expect(page.getByText(plan.name, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('لا توجد مهام في هذا النطاق الزمني.')).toBeVisible();
  await page.reload();
  await expect(page.getByText(plan.name, { exact: true }).first()).toBeVisible();
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('main[dir="rtl"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await test.info().attach('student-school-plan-' + width, { body: await page.screenshot(), contentType: 'image/png' });
  }

  await page.route('**/api/v1/study-plans/plan-school-1', (route) =>
    json(route, { plan: { ...plan, studentId: 'another-student' } }),
  );
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'تعذر فتح الخطة المطلوبة' })).toBeVisible();
  await expect(page.getByText(plan.name, { exact: true })).toHaveCount(0);
});

test('supervisor opens only exact class teaching options and previews without booking',async({page})=>{
 await staffFoundation(page,supervisor);
 await page.route('**/api/v1/interventions/staff?**',route=>json(route,{items:[baseIntervention],page:1,limit:50,hasMore:false}));
 let options=0,previews=0;
 await page.route('**/api/v1/interventions/staff/schedule-options?*',route=>{options++;const q=new URL(route.request().url()).searchParams;expect(Object.fromEntries(q)).toEqual({schoolId:'school-1',classId:'class-1',pathId:'path-1',subjectId:'subject-1',skillId:'skill-1'});return json(route,{options:[{assignmentId:'assign-1',teacherId:'teacher-1',teacherName:'معلم النسبة'}],hasMore:false})});
 await page.route('**/api/v1/interventions/staff/schedule-preview',route=>{previews++;const b=route.request().postDataJSON();expect(b.interventionIds).toEqual(['intervention-1']);expect(b.slots[0].assignmentId).toBe('assign-1');expect(route.request().headers()['x-csrf-token']).toBe('csrf-intervention');return json(route,{previewOnly:true,availabilitySource:'staff_supplied_unconfirmed',conflictScope:'recorded_same_school_remedial_only',sessions:[{...b.slots[0],teacherId:'teacher-1',interventionIds:b.interventionIds}],deferred:[]})});
 await page.goto('/supervisor-dashboard/interventions');await page.getByRole('button',{name:'فتح معاينة حصص الدعم'}).click();expect(options).toBe(0);
 await page.getByLabel('نطاق تنسيق الدعم').selectOption('school-1:class-1:path-1:subject-1:skill-1');await page.getByRole('checkbox',{name:/طالب مستهدف/}).check();await page.getByLabel('تكليف معلم الدعم').selectOption('assign-1');expect(options).toBe(1);
 const [start,end]=await page.evaluate(()=>{const local=(ms:number)=>{const d=new Date(ms);return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};return [local(Date.now()+86400000),local(Date.now()+86400000+3600000)]});
 await page.getByLabel('بداية موعد الدعم').fill(start);await page.getByLabel('نهاية موعد الدعم').fill(end);await page.getByLabel('سعة موعد الدعم').fill('3');await page.getByRole('button',{name:'إضافة وقت مقترح'}).click();expect(previews).toBe(0);
 await page.getByRole('button',{name:'معاينة تنسيق الحصص'}).click();await expect(page.getByRole('region',{name:'نتيجة معاينة حصص الدعم'})).toContainText('معلم النسبة');expect(previews).toBe(1);
 await page.getByLabel('حالة التدخل').selectOption('completed');await expect(page.getByRole('region',{name:'نتيجة معاينة حصص الدعم'})).toHaveCount(0);
});

test('intervention requires an explicit student and searches beyond the first registry page',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 const all=Array.from({length:130},(_,i)=>({userId:'student-'+(i+1),name:'طالب تدخل '+(i+1),status:'active',email:'',roles:['student'],classIds:['class-1']}));
 const reads:{page:number;limit:number;search:string;classId:string}[]=[];
 await page.route('**/api/v1/schools/school-1/roster?**',r=>{
   const p=new URL(r.request().url()).searchParams;
   const page=Number(p.get('page')),limit=Number(p.get('limit')),search=p.get('search')||'',classId=p.get('classId')||'';
   reads.push({page,limit,search,classId});
   const filtered=all.filter(row=>row.name.includes(search));
   return json(r,{members:filtered.slice((page-1)*limit,page*limit),pagination:{page,limit,total:filtered.length,totalPages:Math.ceil(filtered.length/limit)}});
 });
 let posts:unknown[]=[];let rows:any[]=[{...baseIntervention,studentId:'student-129',studentName:'طالب تدخل 129'}];
 await page.route('**/api/v1/interventions/staff**',r=>{
  if(new URL(r.request().url()).pathname!=='/api/v1/interventions/staff')return r.fallback();
  if(r.request().method()==='GET')return json(r,{items:rows,page:1,limit:50,hasMore:false});
  posts.push(r.request().postDataJSON());rows=[...rows,{...baseIntervention,id:'intervention-121',studentId:'student-121',studentName:'طالب تدخل 121'}];
  return json(r,{intervention:rows.at(-1)},201);
 });
 await page.goto('/school-director-dashboard/interventions');
 await expect(page.getByRole('heading',{name:'التدخلات والخطط العلاجية'})).toBeVisible();
 const picker=page.getByLabel('الطالب',{exact:true});
 await expect(picker.locator('option')).toHaveCount(21);
 await expect(picker).toHaveValue('');
 await page.getByLabel('مادة التدخل').selectOption('subject-1');
 await page.getByLabel('مهارة التدخل').selectOption('skill-1');
 const create=page.getByRole('button',{name:'إنشاء خطة علاج'});
 await expect(create).toBeDisabled();
 await expect(page.getByRole('article').filter({hasText:'طالب تدخل 129'})).toBeVisible();
 await page.getByRole('button',{name:'الصفحة التالية للطلاب'}).click();
 await picker.selectOption('student-21');
 await expect(page.getByText('الطالب المحدد: طالب تدخل 21')).toBeVisible();
 const search=page.getByLabel('بحث عن طالب للتدخل');
 await search.fill('طالب تدخل 121');
 await expect(page.getByText('الطالب المحدد: طالب تدخل 21')).toBeVisible();
 await picker.selectOption('student-121');
 expect(reads.at(-1)).toEqual({page:1,limit:20,search:'طالب تدخل 121',classId:'class-1'});
 expect(posts).toHaveLength(0);
 await expect(create).toBeEnabled();await create.click();
 await expect.poll(()=>posts.length).toBe(1);expect(posts[0]).toMatchObject({studentId:'student-121',classId:'class-1',schoolId:'school-1'});
 await expect(page.getByRole('article').filter({hasText:'طالب تدخل 121'})).toBeVisible();
 await expect(page.getByRole('article').filter({hasText:'طالب تدخل 129'})).toBeVisible();
});

test('intervention does not post after departing and returning to a class during CSRF',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 await page.route('**/api/v1/schools/school-1/classes?**',r=>json(r,{classes:[{id:'class-1',schoolId:'school-1',name:'الأول أ',status:'active'},{id:'class-2',schoolId:'school-1',name:'الأول ب',status:'active'}],pagination:{page:1,limit:100,total:2,totalPages:1}}));
 await page.route('**/api/v1/schools/school-1/roster?**',r=>{const c=new URL(r.request().url()).searchParams.get('classId');return json(r,{members:[{userId:'student-'+c,name:'طالب '+c,roles:['student'],status:'active',classIds:[c]}],pagination:{page:1,limit:20,total:1,totalPages:1}})});
 let csrfStarted=false,release!:()=>void,posts=0;
 const hold=new Promise<void>(resolve=>{release=resolve});
 await page.route('**/api/v1/auth/csrf',async r=>{csrfStarted=true;await hold;return json(r,{csrfToken:'delayed'})});
 await page.route('**/api/v1/interventions/staff**',r=>{
  if(new URL(r.request().url()).pathname!=='/api/v1/interventions/staff')return r.fallback();
  if(r.request().method()==='GET')return json(r,{items:[],page:1,limit:50,hasMore:false});
  posts++;return json(r,{intervention:baseIntervention},201);
 });
 await page.goto('/school-director-dashboard/interventions');
 await page.getByLabel('الطالب',{exact:true}).selectOption('student-class-1');
 await page.getByLabel('مادة التدخل').selectOption('subject-1');await page.getByLabel('مهارة التدخل').selectOption('skill-1');
 await page.getByRole('button',{name:'إنشاء خطة علاج'}).click();await expect.poll(()=>csrfStarted).toBe(true);
 await expect(page.getByLabel('مهارة التدخل')).toBeDisabled();await expect(page.getByLabel('الحد العلاجي')).toBeDisabled();
 await page.getByLabel('الفصل',{exact:true}).selectOption('class-2');await page.getByLabel('الفصل',{exact:true}).selectOption('class-1');
 const received=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/auth/csrf');release();await received;
 await expect(page.getByLabel('الطالب',{exact:true})).toHaveValue('');
 await expect(page.getByRole('button',{name:'إنشاء خطة علاج'})).toBeDisabled();
 await page.waitForTimeout(200);expect(posts).toBe(0);
});

test('view-only director has saved names but no creation roster or write controls',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 await page.route('**/api/v1/schools/context',r=>json(r,{contexts:[{schoolId:'school-1',schoolName:'مدرسة المئة',role:'school_admin',permissions:['SCHOOL_INTERVENTIONS_VIEW','SCHOOL_STUDENTS_VIEW'],modules:['INTERVENTION_CENTER'],source:'membership'}]}));
 let reads=0;await page.route('**/api/v1/schools/school-1/roster?**',r=>{reads++;return json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}})});
 await page.route('**/api/v1/interventions/staff?**',r=>json(r,{items:[baseIntervention],page:1,limit:50,hasMore:false}));
 await page.goto('/school-director-dashboard/interventions');
 await expect(page.getByRole('article').filter({hasText:'طالب مستهدف'})).toBeVisible();
 await expect(page.getByRole('button',{name:'إنشاء خطة علاج'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'قياس النتيجة'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'إكمال'})).toHaveCount(0);
 expect(reads).toBe(0);
});

test('intervention view without student roster permission does not request roster or claim a known name',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 await page.route('**/api/v1/schools/context',r=>json(r,{contexts:[{schoolId:'school-1',schoolName:'مدرسة المئة',role:'school_admin',permissions:['SCHOOL_INTERVENTIONS_VIEW','SCHOOL_INTERVENTIONS_MANAGE'],modules:['INTERVENTION_CENTER'],source:'membership'}]}));
 let reads=0;await page.route('**/api/v1/schools/school-1/roster?**',r=>{reads++;return json(r,{members:[],pagination:{page:1,limit:20,total:0,totalPages:0}})});
 const {studentName:_hidden,...unnamed}=baseIntervention;
 await page.route('**/api/v1/interventions/staff?**',r=>json(r,{items:[unnamed],page:1,limit:50,hasMore:false}));
 await page.goto('/school-director-dashboard/interventions');
 await expect(page.getByText('اسم الطالب غير متاح في النطاق الحالي',{exact:true})).toBeVisible();
 await expect(page.getByText(/يلزم إذن عرض طلاب المدرسة/)).toBeVisible();
 await expect(page.getByRole('button',{name:'إنشاء خطة علاج'})).toHaveCount(0);
 expect(reads).toBe(0);
});
test('intervention empty list is distinct from unavailable list and retry restores it',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 let failure=true;
 await page.route('**/api/v1/interventions/staff?**',r=>failure?json(r,{message:'تعذر قراءة القائمة'},503):json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.goto('/school-director-dashboard/interventions');
 const alert=page.getByRole('alert').filter({hasText:'تعذر قراءة القائمة'});
 await expect(alert).toBeVisible();await expect(page.getByText('لا توجد تدخلات في هذا النطاق.')).toHaveCount(0);
 failure=false;await alert.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByText('لا توجد تدخلات في هذا النطاق.')).toBeVisible();await expect(alert).toHaveCount(0);
});

test('one-answer baseline never claims a descriptive change even with sufficient later evidence',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 const limited={...baseIntervention,baseline:{evidenceCount:1,correct:1,accuracy:100},outcome:{evidenceCount:5,correct:4,accuracy:80}};
 await page.route('**/api/v1/interventions/staff?**',r=>json(r,{items:[limited],page:1,limit:50,hasMore:false}));
 await page.goto('/school-director-dashboard/interventions');
 await expect(page.getByText(/دقة الإجابات قبل التدخل: أدلة غير كافية/)).toBeVisible();
 await expect(page.getByText(/القياس اللاحق: 80.0%/)).toBeVisible();
 await expect(page.getByText(/فرق الأداء غير متاح لعدم كفاية أحد القياسين/)).toBeVisible();
 await expect(page.getByText(/فرق وصفي/)).toHaveCount(0);
 await page.reload();
 await expect(page.getByText(/فرق الأداء غير متاح لعدم كفاية أحد القياسين/)).toBeVisible();
});

test('intervention list pages are server-bounded, retry the same page, and reset on scope change',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 const reads:{page:number;status:string;limit:number;classId:string}[]=[];let failSecond=true;
 await page.route('**/api/v1/interventions/staff?**',r=>{
  const q=new URL(r.request().url()).searchParams;const n=Number(q.get('page'));const status=q.get('status')||'active';const limit=Number(q.get('limit'));const classId=q.get('classId')||'';
  reads.push({page:n,status,limit,classId});
  if(n===2&&failSecond)return json(r,{message:'تعذر الصفحة الثانية'},503);
  const count=status==='active'?(n===1?50:n===2?2:0):1;
  const items=Array.from({length:count},(_,i)=>({...baseIntervention,id:'intervention-'+status+'-'+((n-1)*50+i+1),studentName:'طالب صفحة '+((n-1)*50+i+1),studentId:'student-'+((n-1)*50+i+1),status}));
  return json(r,{items,page:n,limit:50,hasMore:status==='active'&&n===1});
 });
 await page.goto('/school-director-dashboard/interventions');
 const list=page.getByRole('region',{name:'التدخلات الحالية'});
 await expect(list.getByText('طالب صفحة 50',{exact:true})).toBeVisible();
 expect(reads.filter(r=>r.page!==1)).toHaveLength(0);
 const next=list.getByRole('button',{name:'الصفحة التالية للتدخلات'});
 await next.click();
 const failure=list.getByRole('alert').filter({hasText:'تعذر الصفحة الثانية'});
 await expect(failure).toBeVisible();
 await expect(list.getByText('طالب صفحة 50',{exact:true})).toHaveCount(0);
 failSecond=false;
 await failure.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(list.getByText('طالب صفحة 51',{exact:true})).toBeVisible();
 await expect(next).toBeDisabled();
 expect(reads.filter(r=>r.page===2)).toHaveLength(2);
 await page.getByLabel('حالة التدخل',{exact:true}).selectOption('completed');
 await expect(list.getByText('طالب صفحة 1',{exact:true})).toBeVisible();
 expect(reads.at(-1)).toEqual({page:1,status:'completed',limit:50,classId:'class-1'});
 await expect(list.getByRole('button',{name:'الصفحة السابقة للتدخلات'})).toBeDisabled();
});

test('switching to a school with no classes stops the list spinner without a false empty result',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 const contextFor=(schoolId:string)=>({schoolId,schoolName:schoolId==='school-1'?'مدرسة أولى':'مدرسة بلا فصول',role:'school_admin',permissions:['SCHOOL_INTERVENTIONS_VIEW','SCHOOL_INTERVENTIONS_MANAGE','SCHOOL_STUDENTS_VIEW'],modules:['INTERVENTION_CENTER'],source:'membership'});
 await page.route('**/api/v1/schools/context',r=>json(r,{contexts:[contextFor('school-1'),contextFor('school-2')]}));
 await page.route('**/api/v1/schools/school-2/classes?**',r=>json(r,{classes:[],pagination:{page:1,limit:100,total:0,totalPages:0}}));
 let started=false;let release!:()=>void;const pending=new Promise<void>(r=>release=r);const reads:string[]=[];
 await page.route('**/api/v1/interventions/staff?**',async r=>{
  const school=new URL(r.request().url()).searchParams.get('schoolId')||'';reads.push(school);
  if(school==='school-1'){started=true;await pending;try{return await json(r,{items:[baseIntervention],page:1,limit:50,hasMore:false})}catch{return}}
  return json(r,{items:[],page:1,limit:50,hasMore:false});
 });
 try{
  await page.goto('/school-director-dashboard/interventions');
  await expect.poll(()=>started).toBe(true);
  await page.getByLabel('المدرسة',{exact:true}).selectOption('school-2');
  const list=page.getByRole('region',{name:'التدخلات الحالية'});
  await expect(list.getByText('لا توجد فصول نشطة في هذه المدرسة.')).toBeVisible();
  await expect(list.getByText('جارٍ التحميل…',{exact:true})).toHaveCount(0);
  await expect(list.getByText('لا توجد تدخلات في هذا النطاق.')).toHaveCount(0);
  expect(reads.filter(s=>s==='school-2')).toHaveLength(0);
 }finally{release()}
});

test('intervention class selector reads every bounded class page and retries a class read failure',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 await page.route('**/api/v1/schools/context',r=>json(r,{contexts:[{schoolId:'school-1',schoolName:'مدرسة المئة',role:'school_admin',permissions:['SCHOOL_INTERVENTIONS_VIEW'],modules:['INTERVENTION_CENTER'],source:'membership'}]}));
 let fail=true;const classPages:number[]=[];const listReads:string[]=[];
 await page.route('**/api/v1/schools/school-1/classes?**',r=>{
  const n=Number(new URL(r.request().url()).searchParams.get('page'));classPages.push(n);
  if(fail)return json(r,{message:'تعذر تحميل الفصول'},503);
  const count=n===1?100:1;
  const classes=Array.from({length:count},(_,i)=>({id:'class-'+((n-1)*100+i+1),name:'فصل '+((n-1)*100+i+1),schoolId:'school-1',status:'active',code:'c'+((n-1)*100+i+1)}));
  return json(r,{classes,pagination:{page:n,limit:100,total:101,totalPages:2}});
 });
 await page.route('**/api/v1/interventions/staff?**',r=>{
  const cl=new URL(r.request().url()).searchParams.get('classId')||'';listReads.push(cl);
  return json(r,{items:[],page:1,limit:50,hasMore:false});
 });
 await page.goto('/school-director-dashboard/interventions');
 const alert=page.getByRole('alert').filter({hasText:'تعذر تحميل الفصول'});
 await expect(alert).toBeVisible();
 expect(listReads).toHaveLength(0);
 fail=false;
 await alert.getByRole('button',{name:'إعادة تحميل الفصول'}).click();
 await page.getByLabel('الفصل',{exact:true}).selectOption('class-101');
 await expect.poll(()=>listReads.at(-1)).toBe('class-101');
 expect(classPages).toEqual([1,1,2]);
 await expect(page.getByText('لا توجد تدخلات في هذا النطاق.')).toBeVisible();
});

test('unavailable school context does not claim there are no schools and can be retried',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 let fail=true;const reads:string[]=[];
 await page.route('**/api/v1/schools/context',r=>fail?json(r,{message:'تعذر نطاق المدارس'},503):json(r,{contexts:[{schoolId:'school-1',schoolName:'مدرسة المئة',role:'school_admin',permissions:['SCHOOL_INTERVENTIONS_VIEW'],modules:['INTERVENTION_CENTER'],source:'membership'}]}));
 await page.route('**/api/v1/interventions/staff?**',r=>{reads.push(r.request().url());return json(r,{items:[],page:1,limit:50,hasMore:false})});
 await page.goto('/school-director-dashboard/interventions');
 const alert=page.getByRole('alert').filter({hasText:'تعذر نطاق المدارس'});
 await expect(alert).toBeVisible();
 await expect(page.getByText('لا توجد مدارس متاحة للتدخلات في هذا الحساب.')).toHaveCount(0);
 expect(reads).toHaveLength(0);fail=false;
 await alert.getByRole('button',{name:'إعادة تحميل نطاق المدارس'}).click();
 await expect(page.getByText('لا توجد تدخلات في هذا النطاق.')).toBeVisible();
 expect(reads).toHaveLength(1);
});

test('uncertain intervention create from page two returns to newest active entries without retrying the mutation',async({page})=>{
 await staffFoundation(page,schoolAdmin);
 const rows=Array.from({length:51},(_,i)=>({...baseIntervention,id:'existing-'+(i+1),studentId:'old-student-'+(i+1),studentName:'قديم '+(i+1)}));
 let writes=0;
 await page.route('**/api/v1/interventions/staff**',r=>{
  const req=r.request();
  if(req.method()==='POST'){writes++;rows.unshift({...baseIntervention,id:'newest',studentName:'التدخل المحفوظ'});return json(r,{message:'تعذر التأكد'},503)}
  const q=new URL(req.url()).searchParams;const n=Number(q.get('page'));return json(r,{items:rows.slice((n-1)*50,n*50),page:n,limit:50,hasMore:rows.length>n*50});
 });
 await page.goto('/school-director-dashboard/interventions');
 const list=page.getByRole('region',{name:'التدخلات الحالية'});
 await list.getByRole('button',{name:'الصفحة التالية للتدخلات'}).click();
 await expect(list.getByText('قديم 51',{exact:true})).toBeVisible();
 await page.getByLabel('الطالب',{exact:true}).selectOption('student-1');
 await page.getByLabel('مادة التدخل').selectOption('subject-1');
 await page.getByLabel('مهارة التدخل').selectOption('skill-1');
 await page.getByRole('button',{name:'إنشاء خطة علاج'}).click();
 await expect(page.getByText(/تعذر التأكد من حفظ التدخل/)).toBeVisible();
 await expect(list.getByText('التدخل المحفوظ',{exact:true})).toBeVisible();
 await expect(list.getByText(/صفحة 1 · حتى 50 تدخلًا/)).toBeVisible();
 expect(writes).toBe(1);
 await expect(page.getByRole('button',{name:'إنشاء خطة علاج'})).toBeDisabled();
});
