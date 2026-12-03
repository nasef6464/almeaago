import { expect, test, type Page, type Route } from '@playwright/test';

const supervisor={id:'supervisor-1',email:'supervisor@example.test',name:'مشرف المدرسة',status:'active',avatarUrl:'',emailVerified:true,role:'supervisor',roles:['supervisor']};
const contexts=[
 {schoolId:'school-1',schoolName:'مدرسة الأولى',role:'supervisor',permissions:[],modules:['SCHOOL_CORE'],source:'scope'},
 {schoolId:'school-2',schoolName:'مدرسة الثانية',role:'supervisor',permissions:[],modules:['SCHOOL_CORE'],source:'scope'},
];
const students:Record<string,unknown[]>={
 'school-1':[{userId:'student-one',name:'طالب الأولى',email:'first@example.test',status:'active',roles:['student'],classIds:['class-a']}],
 'school-2':[{userId:'student-two',name:'طالب الثانية',email:'second@example.test',status:'active',roles:['student'],classIds:['class-b']}],
};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
async function auth(page:Page){
 await page.route('**/api/v1/auth/me',route=>json(route,{user:supervisor}));
 await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'csrf'}));
}
async function mockRoster(page:Page){
 await auth(page);
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts}));
 await page.route('**/api/v1/schools/*/classes?*',route=>json(route,{classes:[],pagination:{page:1,limit:100,total:0,totalPages:1}}));
 await page.route('**/api/v1/reports/overview?*',route=>json(route,{scope:{studentCount:1},assessment:{averageScore:85,attemptCount:2,passRate:90},weakestSkills:[]}));
 await page.route('**/api/v1/schools/*/roster?*',route=>{
  const school=route.request().url().split('/schools/')[1].split('/')[0];
  const items=students[school]||[];
  return json(route,{members:items,pagination:{page:1,limit:20,total:items.length,totalPages:1}});
 });
 await page.route('**/api/v1/classroom/teacher/sessions**',route=>json(route,{sessions:[]}));
}
const original=['الملخص العام','تعلم الطلاب وجاهزيتهم','الحصص المباشرة','الاختبارات والتحليل','المراقبة الحية','خريطة المهارات','تقارير الأداء'];

test('supervisor transfers a student between delegated classes and reads the saved roster', async ({ page }) => {
  test.setTimeout(60_000);
  await mockRoster(page);
  const schoolId = 'school-1';
  const source = { id: 'class-a', schoolId, name: 'الأول أ', status: 'active' };
  const target = { id: 'class-b', schoolId, name: 'الثاني ب', status: 'active' };
  let currentClass = source.id;
  let classLoadFailed = false;
  let writes = 0;
  let rosterReads = 0;
  await page.route('**/api/v1/schools/school-1/classes?*', route => {
    if (!classLoadFailed) {
      classLoadFailed = true;
      return json(route, { message: 'Unavailable' }, 503);
    }
    const pageNumber = Number(new URL(route.request().url()).searchParams.get('page'));
    return json(route, { classes: [pageNumber === 1 ? source : target], pagination: { page: pageNumber, totalPages: 2 } });
  });
  await page.route('**/api/v1/schools/school-1/roster?*', route => {
    rosterReads++;
    return json(route, {
      members: [{ userId: 'student-one', name: 'طالب الأولى', email: 'first@example.test', status: 'active', roles: ['student'], classIds: [currentClass] }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });
  await page.route('**/api/v1/schools/school-1/supervisor/students/student-one/class', route => {
    expect(route.request().method()).toBe('PUT');
    expect(route.request().headers()['x-csrf-token']).toBe('csrf');
    expect(route.request().postDataJSON()).toEqual({ fromClassId: source.id, classId: target.id });
    if (++writes === 1) return json(route, { message: 'Unavailable' }, 503);
    currentClass = target.id;
    return json(route, { classId: currentClass, idempotent: false });
  });
  await page.goto('/supervisor-dashboard');
  const select = page.getByRole('combobox', { name: 'نقل الطالب طالب الأولى إلى فصل آخر' });
  await expect(page.getByRole('alert')).toContainText('تعذر تحميل الفصول المتاحة للنقل');
  await expect(select).toHaveCount(0);
  await page.getByRole('button', { name: 'إعادة تحميل الفصول' }).click();
  await expect(select).toHaveValue(source.id);
  await expect(select.getByRole('option')).toHaveCount(2);
  page.once('dialog', confirmation => confirmation.dismiss());
  await select.selectOption(target.id);
  expect(writes).toBe(0);
  await expect(select).toHaveValue(source.id);
  page.on('dialog', confirmation => confirmation.accept());
  await select.selectOption(target.id);
  await expect(page.getByRole('alert')).toContainText('تعذر نقل الطالب');
  await expect(select).toHaveValue(source.id);
  const before = rosterReads;
  await select.selectOption(target.id);
  await expect(select).toHaveValue(target.id);
  expect(rosterReads).toBeGreaterThan(before);
  await page.reload({ waitUntil: 'commit' });
  await expect(select).toHaveValue(target.id, { timeout: 15_000 });
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(select).toBeVisible();
    await test.info().attach(`supervisor-transfer-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  }
  await page.getByLabel('المدرسة').selectOption('school-2');
  await expect(page.getByText('طالب الثانية')).toBeVisible();
  await expect(select).toHaveCount(0);
});

for(const width of [390,820,1440]){
 test('supervisor roster keeps original navigation and school scope at '+width,async({page})=>{
  await mockRoster(page);
  await page.setViewportSize({width,height:900});
  await page.goto('/supervisor-dashboard');
  await expect(page.getByRole('heading',{name:'لوحة الإشراف'})).toBeVisible();
  const nav=page.getByRole('navigation',{name:'أقسام لوحة المشرف'});
  for(const label of original)await expect(nav.getByText(label,{exact:true})).toHaveCount(1);
  const names=await nav.locator('button').allTextContents();
  expect(names.map(s=>s.trim())).toEqual(original);
  const groupStudents=nav.locator('details').filter({has:page.locator('summary',{hasText:'الطلاب والحصص'})});
  await expect(groupStudents).toHaveAttribute('open','');
  await expect(nav.locator('details[open]')).toHaveCount(1);
  await expect(nav.locator('summary')).toHaveCount(4);
  await nav.locator('summary',{hasText:'الرئيسية'}).click();
  await expect(nav.locator('details[open]')).toHaveCount(1);
  await expect(nav.locator('details').filter({has:page.locator('summary',{hasText:'الرئيسية'})})).toHaveAttribute('open','');
  await nav.locator('summary',{hasText:'الطلاب والحصص'}).click();
  await expect(groupStudents).toHaveAttribute('open','');
  const breadcrumb=page.getByRole('navigation',{name:'مسار الصفحة'});
  await expect(breadcrumb).toContainText('الطلاب والحصص');
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('تعلم الطلاب وجاهزيتهم');
  await expect(page.getByText('طالب الأولى')).toBeVisible();
  await expect(page.getByText('طالب الثانية')).toHaveCount(0);
  await page.getByLabel('المدرسة').selectOption('school-2');
  await expect(page.getByText('طالب الثانية')).toBeVisible();
  await expect(page.getByText('طالب الأولى')).toHaveCount(0);
  await nav.locator('summary',{hasText:'الرئيسية'}).click();
  await nav.getByRole('button',{name:'الملخص العام'}).click();
  await expect(page).toHaveURL(/tab=overview/);
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('الملخص العام');
  await page.reload();
  await expect(nav.getByRole('button',{name:'الملخص العام'})).toHaveAttribute('aria-current','page');
  await page.goBack();
  await expect(nav.getByRole('button',{name:'تعلم الطلاب وجاهزيتهم'})).toHaveAttribute('aria-current','page');
  await expect(page.locator('body')).not.toContainText('SUPERVISOR WORKSPACE');
  await expect(page.locator('body')).not.toContainText('الصلاحيات الفعلية');
  await test.info().attach('supervisor-'+width,{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 });
}
test('all supervisor sections are enabled and navigable, invalid tab fails closed to student view',async({page})=>{
 await mockRoster(page);
 await page.route('**/api/v1/assessments?*',route=>json(route,{items:[]}));
 await page.goto('/supervisor-dashboard?tab=tests');
 const nav=page.getByRole('navigation',{name:'أقسام لوحة المشرف'});
 await expect(nav.getByRole('button',{name:'الاختبارات والتحليل'})).toBeEnabled();
 await expect(nav.getByRole('button',{name:'الاختبارات والتحليل'})).toHaveAttribute('aria-current','page');
 await nav.locator('summary',{hasText:'الرئيسية'}).click();
 await nav.getByRole('button',{name:'الملخص العام'}).click();
 await expect(page).toHaveURL(/tab=overview/);
 await expect(nav.getByRole('button',{name:'الملخص العام'})).toHaveAttribute('aria-current','page');
 await page.goBack();
 await expect(page).toHaveURL(/tab=tests/);
 await expect(nav.getByRole('button',{name:'الاختبارات والتحليل'})).toHaveAttribute('aria-current','page');
 await page.goto('/supervisor-dashboard?tab=unknown-section');
 await expect(nav.getByRole('button',{name:'تعلم الطلاب وجاهزيتهم'})).toHaveAttribute('aria-current','page');
 await expect(page.getByText('طالب الأولى')).toBeVisible();
});
test('non-supervisor cannot read school contexts or student roster',async({page})=>{
 const student={...supervisor,id:'student-1',role:'student',roles:['student']};
 let protectedReads=0;
 await page.route('**/api/v1/auth/me',route=>json(route,{user:student}));
 await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'csrf'}));
 await page.route('**/api/v1/schools/context',route=>{protectedReads++;return json(route,{contexts},200);});
 await page.route('**/api/v1/schools/*/roster?*',route=>{protectedReads++;return json(route,{members:students['school-1'],pagination:{page:1,limit:20,total:1,totalPages:1}});});
 await page.goto('/supervisor-dashboard');
 await expect(page.getByText('هذه الصفحة مخصصة للمشرف.')).toBeVisible();
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
 expect(protectedReads).toBe(0);
});
test('supervisor student list uses original show-more and show-less controls without losing scope',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[contexts[0]]}));
 await page.route('**/api/v1/schools/*/roster?*',route=>{
  const url=new URL(route.request().url());
  const current=Number(url.searchParams.get('page')||1);
  const start=(current-1)*20;
  const members=Array.from({length:25},(_,i)=>({userId:'s-'+i,name:'طالب رقم '+(i+1),email:'s'+i+'@school.test',status:'active',roles:['student'],classIds:['class-a']})).slice(start,start+20);
  return json(route,{members,pagination:{page:current,limit:20,total:25,totalPages:2}});
 });
 await page.goto('/supervisor-dashboard');
 await expect(page.getByText('طالب رقم 1',{exact:true})).toBeVisible();
 await expect(page.getByText('طالب رقم 21',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'عرض المزيد'}).click();
 await expect(page.getByText('طالب رقم 21',{exact:true})).toBeVisible();
 await expect(page.getByText('طالب رقم 1',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'عرض أقل'}).click();
 await expect(page.getByText('طالب رقم 21',{exact:true})).toHaveCount(0);
 await expect(page.getByText('طالب رقم 1',{exact:true})).toBeVisible();
});
test('supervisor failed context and roster reads fail closed, preserve search and retry',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/schools/*/classes?*',route=>json(route,{classes:[],pagination:{page:1,totalPages:1}}));
 let contextFail=true;
 await page.route('**/api/v1/schools/context',route=>{
  if(contextFail){contextFail=false;return json(route,{message:'فشل النطاق'},503);}
  return json(route,{contexts});
 });
 let rosterFailures=2;
 await page.route('**/api/v1/schools/*/roster?*',route=>{
  if(rosterFailures>0){rosterFailures--;return json(route,{message:'فشل الطلاب'},503);}
  return json(route,{members:students['school-1'],pagination:{page:1,limit:20,total:1,totalPages:1}});
 });
 await page.goto('/supervisor-dashboard');
 await expect(page.getByRole('alert')).toContainText('فشل النطاق');
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
 await page.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByRole('alert')).toContainText('فشل الطلاب');
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
 await page.getByLabel('بحث عن طالب').fill('طالب');
 await expect(page.getByRole('alert')).toContainText('فشل الطلاب');
 await page.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByText('طالب الأولى')).toBeVisible();
 await expect(page.getByLabel('بحث عن طالب')).toHaveValue('طالب');
});
test('supervisor student profile alert action shows honest intervention status feedback',async({page})=>{
 await mockRoster(page);
 await page.goto('/supervisor-dashboard?tab=students');
 await expect(page.getByText('طالب الأولى')).toBeVisible();
 await page.getByRole('button',{name:'الملف والمهارات'}).click();
 await expect(page.getByRole('heading',{name:'طالب الأولى'})).toBeVisible();
 await page.getByRole('button',{name:'إرسال تنبيه'}).click();
 await expect(page.getByRole('heading',{name:'طالب الأولى'})).toHaveCount(0);
 const status=page.getByRole('status');
 await expect(status).toBeVisible();
 await expect(status).toContainText('تم تسجيل تنبيه المتابعة الأكاديمية للطالب "طالب الأولى" وإدراجه في خطة التدخل المدرسي.');
 await status.getByRole('button',{name:'إغلاق'}).click();
 await expect(page.getByRole('status')).toHaveCount(0);
});
test('supervisor overview and reports tabs render authentic scoped data', async ({ page }) => {
 await mockRoster(page);
 // Overview
 await page.goto('/supervisor-dashboard?tab=overview');
 await expect(page.getByText('إجمالي طلاب المدرسة')).toBeVisible();
 await expect(page.getByText('متوسط درجات الطلاب')).toBeVisible();
 await expect(page.getByText('محاولات الاختبارات')).toBeVisible();
 await expect(page.getByText('فصول تحت الإشراف')).toBeVisible();

 // Reports Panel
 await page.goto('/supervisor-dashboard?tab=reports');
 await expect(page.getByRole('heading', { name: 'تقارير الأداء المعتمدة وتوزيع المستويات' })).toBeVisible();
 await expect(page.getByRole('button', { name: 'تصدير CSV' })).toBeVisible();
 await expect(page.getByRole('button', { name: 'طباعة' })).toBeVisible();
});

test('supervisor live sessions and monitoring tabs render honest states', async ({ page }) => {
 await mockRoster(page);
 // Live Sessions (Honest empty state)
 await page.goto('/supervisor-dashboard?tab=live-sessions');
 await expect(page.getByText('الحصص التفاعلية المباشرة')).toBeVisible();
 await expect(page.getByText('لا توجد حصص تفاعلية مباشرة مجدولة حالياً لهذه المدرسة.')).toBeVisible();

 // Live Sessions (With real scheduled session)
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) =>
  json(route, {
   sessions: [
    {
     id: 'sess-live-01',
     schoolId: 'school-1',
     classId: 'class-a',
     subjectId: 'subj-1',
     teacherId: 'teacher-1',
     status: 'live',
     day: '2026-11-24',
     period: 1,
     publishedMode: 'batch',
     activeBatchId: '',
     activeQuestionOrdinal: null,
     pinExpiresAt: '',
     revision: 1,
     startedAt: null,
     endedAt: null,
     createdAt: '',
     updatedAt: '',
    },
   ],
  }),
 );
 await page.goto('/supervisor-dashboard?tab=live-sessions');
 await expect(page.getByText('حصة تفاعلية - 2026-11-24')).toBeVisible();
 await expect(page.getByText('بث مباشر الآن')).toBeVisible();
 await expect(page.getByRole('link', { name: 'دخول الحصة' })).toBeVisible();

 // Live Monitoring (reflects active session from above)
 await page.goto('/supervisor-dashboard?tab=live-monitoring');
 await expect(page.getByRole('heading', { name: 'شاشة المراقبة الحية للاختبارات' })).toBeVisible();
 await expect(page.getByText('متصل (1 نشط)')).toBeVisible();

 // Live Monitoring (empty state when no active sessions)
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) => json(route, { sessions: [] }));
 await page.reload();
 await expect(page.getByText('متصل (0 نشط)')).toBeVisible();
 await expect(page.getByText('لا يوجد اختبارات نشطة حالياً.')).toBeVisible();
});

test('supervisor live sessions renders honest error alert on 403 or failure with retry', async ({ page }) => {
 await mockRoster(page);
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) =>
  route.fulfill({
   status: 403,
   contentType: 'application/json',
   body: JSON.stringify({ message: 'غير مصرح بالوصول لحصص هذه المدرسة' }),
  }),
 );
 await page.goto('/supervisor-dashboard?tab=live-sessions');
 const alert = page.getByRole('alert');
 await expect(alert).toBeVisible();
 await expect(alert).toContainText('فشل تحميل الحصص المباشرة');
 await expect(alert).toContainText('غير مصرح بالوصول لحصص هذه المدرسة');
 await expect(page.getByText('لا توجد حصص تفاعلية مباشرة مجدولة حالياً لهذه المدرسة.')).not.toBeVisible();

 // Mock recovery on retry
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) =>
  json(route, {
   sessions: [
    {
     id: 'sess-live-02',
     schoolId: 'school-1',
     classId: 'class-a',
     subjectId: 'subj-1',
     teacherId: 'teacher-1',
     status: 'upcoming',
     day: '2026-11-25',
     period: 2,
     publishedMode: 'single',
     activeBatchId: '',
     activeQuestionOrdinal: null,
     pinExpiresAt: '',
     revision: 1,
     startedAt: null,
     endedAt: null,
     createdAt: '',
     updatedAt: '',
    },
   ],
  }),
 );
 await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
 await expect(page.getByText('حصة تفاعلية - 2026-11-25')).toBeVisible();
 await expect(page.getByRole('alert')).not.toBeVisible();
});

test('supervisor skills map reads exact school evidence and clears denied or changed scope', async ({ page }) => {
 test.setTimeout(60_000);
 await mockRoster(page);
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core', route => json(route, {
   paths: [
     { id: 'path-1', code: 'QDR', name: 'القدرات' },
     { id: 'path-2', code: 'SCI', name: 'التحصيلي' },
   ],
   subjects: [
     { id: 'subject-1', pathId: 'path-1', name: 'الكمي' },
     { id: 'subject-2', pathId: 'path-2', name: 'الفيزياء' },
   ],
 }));
 await page.route('**/api/v1/schools/*/classes?*', route => {
   const own = route.request().url().includes('/school-1/');
   const classes = own
     ? [
         { id: 'class-a', schoolId: 'school-1', name: 'الفصل أ', status: 'active' },
         { id: 'class-revoked', schoolId: 'school-1', name: 'الفصل المسحوب', status: 'active' },
         { id: 'class-b', schoolId: 'school-2', name: 'فصل مدرسة أخرى', status: 'active' },
       ]
     : [{ id: 'class-b', schoolId: 'school-2', name: 'الفصل ب', status: 'active' }];
   return json(route, { classes, pagination: { page: 1, limit: 100, total: classes.length, totalPages: 1 } });
 });

 const requests: Array<Record<string, string>> = [];
 await page.route('**/api/v1/learning/evidence?*', route => {
   const params = Object.fromEntries(new URL(route.request().url()).searchParams);
   requests.push(params);
   if (params.classId === 'class-revoked') return json(route, { message: 'Forbidden' }, 403);
   const students = params.schoolId === 'school-1' ? [{
     id: 'student-one', name: 'طالب بأدلة المدرسة الأولى', status: 'insufficient', skillCount: 1,
     skills: [{ id: 'skill-1', name: 'مهارة الكسور', accuracy: 0, questions: 1, correct: 0, tests: 1, status: 'insufficient' }],
   }] : [];
   return json(route, {
     source: 'school_assessment', subjectId: params.subjectId, days: 90, total: students.length,
     filteredTotal: students.length, page: 1, limit: 20,
     summary: { unmeasured: 0, insufficient: students.length, support: 0, developing: 0, ready: 0 },
     policy: { minimumAnswers: 5, supportBelow: 60, readyFrom: 80 }, coverage: 'complete', students,
   });
 });

 await page.goto('/supervisor-dashboard?tab=skills');
 await expect(page.getByRole('heading', { name: 'خريطة المهارات وتحليل الفجوات' })).toBeVisible();
 const panel = page.getByRole('region', { name: 'أدلة اختبارات المدرسة' });
 await expect(panel).toBeVisible();
 await panel.getByLabel('المسار', { exact: true }).selectOption('path-1');
 await expect(panel.getByRole('option', { name: 'الفيزياء' })).toHaveCount(0);
 await panel.getByLabel('المادة', { exact: true }).selectOption('subject-1');
 await expect(panel.getByText('اختر المسار والمادة والفصل لعرض أدلة المهارات.')).toBeVisible();
 await expect(panel.getByRole('option', { name: 'فصل مدرسة أخرى' })).toHaveCount(0);
 expect(requests).toHaveLength(0);
 await panel.getByLabel('الفصل', { exact: true }).selectOption('class-a');

 await expect(panel.getByRole('heading', { name: 'طالب بأدلة المدرسة الأولى' })).toBeVisible();
 await expect(panel.getByText('مهارة الكسور')).toBeVisible();
 await expect(panel.getByText('0%', { exact: true })).toBeVisible();
 expect(requests).toEqual([{
   source: 'school_assessment', schoolId: 'school-1', pathId: 'path-1',
   subjectId: 'subject-1', classId: 'class-a', page: '1', limit: '20',
 }]);

 for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
   await page.setViewportSize({ width, height });
   await expect(panel.getByLabel('الفصل', { exact: true })).toBeVisible();
   expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1
     && getComputedStyle(node).direction === 'rtl')).toBe(true);
   await test.info().attach('supervisor-school-evidence-' + width, {
     body: await panel.screenshot(), contentType: 'image/png',
   });
 }

 await panel.getByLabel('الفصل', { exact: true }).selectOption('class-revoked');
 await expect(panel.getByRole('alert')).toContainText('تعذر تحميل أدلة المهارات.');
 await expect(panel.getByRole('heading', { name: 'طالب بأدلة المدرسة الأولى' })).toHaveCount(0);
 expect(requests.at(-1)).toMatchObject({ schoolId: 'school-1', classId: 'class-revoked' });

 await page.getByLabel('المدرسة', { exact: true }).selectOption('school-2');
 await expect(panel.getByLabel('المسار', { exact: true })).toHaveValue('');
 await expect(panel.getByRole('heading', { name: 'طالب بأدلة المدرسة الأولى' })).toHaveCount(0);
 expect(requests).toHaveLength(2);
 await panel.getByLabel('المسار', { exact: true }).selectOption('path-1');
 await panel.getByLabel('المادة', { exact: true }).selectOption('subject-1');
 await panel.getByLabel('الفصل', { exact: true }).selectOption('class-b');
 await expect(panel.getByText('لا يوجد طلاب مطابقون للفلاتر.')).toBeVisible();
 expect(requests.at(-1)).toMatchObject({ source: 'school_assessment', schoolId: 'school-2', classId: 'class-b', subjectId: 'subject-1' });
});

test('supervisor all 7 tabs display truthful data, functional panels, and respect school isolation', async ({ page }) => {
 await mockRoster(page);
 await page.route('**/api/v1/assessments?*', (route) =>
  json(route, {
   items: [
    { id: 'assess-01', code: 'AS-01', title: 'اختبار تجريبي قياس', kind: 'normal', workflowStatus: 'approved', isPublished: true },
    { id: 'assess-02', code: 'AS-02', title: 'محاكي الوزارة الشامل', kind: 'mock', workflowStatus: 'approved', isPublished: true },
   ],
  }),
 );
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) =>
  json(route, {
   sessions: [
    {
     id: 'sess-01',
     schoolId: 'school-1',
     classId: 'class-a',
     teacherId: 'teacher-1',
     status: 'upcoming',
     day: '2026-11-26',
     period: 1,
    },
   ],
  }),
 );

 // 1. Overview Tab
 await page.goto('/supervisor-dashboard?tab=overview');
 await expect(page.getByRole('heading', { name: 'لوحة الإشراف' })).toBeVisible();
 await expect(page.getByText('85%')).toBeVisible();

 // 2. Students Tab & Student Intelligence Profile
 const nav = page.getByRole('navigation', { name: 'أقسام لوحة المشرف' });
 await nav.locator('summary', { hasText: 'الطلاب والحصص' }).click();
 await nav.getByRole('button', { name: 'تعلم الطلاب وجاهزيتهم' }).click();
 await expect(page.getByText('طالب الأولى')).toBeVisible();
 await page.getByRole('button', { name: 'الملف والمهارات' }).first().click();
 await expect(page.getByRole('button', { name: 'إغلاق الملف الذكي' })).toBeVisible();
 await page.getByRole('button', { name: 'إغلاق الملف الذكي' }).click();
 await expect(page.getByRole('button', { name: 'إغلاق الملف الذكي' })).not.toBeVisible();

 // 3. Live Sessions Tab
 await nav.getByRole('button', { name: 'الحصص المباشرة' }).click();
 await expect(page.getByRole('heading', { name: 'الحصص التفاعلية المباشرة' })).toBeVisible();
 await expect(page.getByText('حصة تفاعلية - 2026-11-26')).toBeVisible();

 // 4. Tests Tab & Filtering
 await nav.locator('summary', { hasText: 'الاختبارات والمراقبة' }).click();
 await nav.getByRole('button', { name: 'الاختبارات والتحليل' }).click();
 await expect(page.getByText('اختبار تجريبي قياس')).toBeVisible();
 await expect(page.getByText('محاكي الوزارة الشامل')).toBeVisible();
 await page.getByRole('button', { name: 'محاكيات قياس ونافس' }).click();
 await expect(page.getByText('محاكي الوزارة الشامل')).toBeVisible();
 await expect(page.getByText('اختبار تجريبي قياس')).not.toBeVisible();
 await page.getByRole('button', { name: /الكل/ }).first().click();
 await expect(page.getByText('اختبار تجريبي قياس')).toBeVisible();

 // 5. Live Monitoring Tab
 await nav.getByRole('button', { name: 'المراقبة الحية' }).click();
 await expect(page.getByRole('heading', { name: 'شاشة المراقبة الحية للاختبارات' })).toBeVisible();
 await expect(page.getByText('متصل (0 نشط)')).toBeVisible();

 // 6. Skills Tab
 await nav.locator('summary', { hasText: 'المهارات والتقارير' }).click();
 await nav.getByRole('button', { name: 'خريطة المهارات' }).click();
 await expect(page.getByRole('heading', { name: 'خريطة المهارات وتحليل الفجوات' })).toBeVisible();

 // 7. Reports Tab & CSV Action
 await nav.getByRole('button', { name: 'تقارير الأداء' }).click();
 await expect(page.getByRole('heading', { name: 'تقارير الأداء المعتمدة وتوزيع المستويات' })).toBeVisible();
 await expect(page.getByRole('button', { name: 'تصدير CSV' })).toBeVisible();

 // School Switch Isolation
 await page.getByLabel('المدرسة').selectOption('school-2');
 await nav.locator('summary', { hasText: 'الطلاب والحصص' }).click();
 await nav.getByRole('button', { name: 'تعلم الطلاب وجاهزيتهم' }).click();
 await expect(page.getByText('طالب الثانية')).toBeVisible();
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
});
