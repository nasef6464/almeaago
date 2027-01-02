import { expect, test, type Page, type Route } from '@playwright/test';
import type { ClassroomSession } from '../../src/features/classroom/api/classroom-types';
import type { SchoolClass } from '../../src/features/organizations/api/organizations-client';
import type { ReportingOverview, ReportingResult, ReportingResultPage } from '../../src/features/reporting/api/reporting-types';

const supervisor={id:'supervisor-1',email:'supervisor@example.test',name:'مشرف المدرسة',status:'active',avatarUrl:'',emailVerified:true,role:'supervisor',roles:['supervisor']};
const contexts=[
 {schoolId:'school-1',schoolName:'مدرسة الأولى',role:'supervisor',permissions:[],modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','QUESTION_BANK','SMART_CLASSROOM','SCHOOL_INTELLIGENCE'],source:'scope'},
 {schoolId:'school-2',schoolName:'مدرسة الثانية',role:'supervisor',permissions:[],modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','QUESTION_BANK','SMART_CLASSROOM','SCHOOL_INTELLIGENCE'],source:'scope'},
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
  await select.selectOption(target.id);
  await page.getByTestId('confirm-dialog-cancel').click();
  expect(writes).toBe(0);
  await expect(select).toHaveValue(source.id);
  await select.selectOption(target.id);
  await page.getByTestId('confirm-dialog-confirm').click();
  await expect(page.getByRole('alert')).toContainText('تعذر نقل الطالب');
  await expect(select).toHaveValue(source.id);
  const before = rosterReads;
  await select.selectOption(target.id);
  await page.getByTestId('confirm-dialog-confirm').click();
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
 // Fail until the test flips the flag, not fail-once: dev StrictMode mounts
 // the dashboard effect twice and aborts the duplicate request, which would
 // otherwise consume a fail-once mock and let the live request succeed.
 let contextFail=true;
 await page.route('**/api/v1/schools/context',route=>{
  if(contextFail)return json(route,{message:'فشل النطاق'},503);
  return json(route,{contexts});
 });
 let rosterFail=true;
 await page.route('**/api/v1/schools/*/roster?*',route=>{
  if(rosterFail)return json(route,{message:'فشل الطلاب'},503);
  return json(route,{members:students['school-1'],pagination:{page:1,limit:20,total:1,totalPages:1}});
 });
 await page.goto('/supervisor-dashboard');
 await expect(page.getByRole('alert')).toContainText('فشل النطاق');
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
 contextFail=false;
 await page.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByRole('alert')).toContainText('فشل الطلاب');
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
 await page.getByLabel('بحث عن طالب').fill('طالب');
 await expect(page.getByRole('alert')).toContainText('فشل الطلاب');
 rosterFail=false;
 await page.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByText('طالب الأولى')).toBeVisible();
 await expect(page.getByLabel('بحث عن طالب')).toHaveValue('طالب');
});
test('supervisor student profile shows roster facts without invented academic activity', async ({ page }) => {
 await mockRoster(page);
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[{...contexts[0],modules:['SCHOOL_CORE']}]}));
 const schoolId = 'school-1';
 const rosterClass: SchoolClass = { id: 'class-a', schoolId, name: 'الأول أ', code: 'A', status: 'active' };
 await page.route('**/api/v1/schools/school-1/classes?*', route => json(route, {
  classes: [rosterClass], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
 }));
 const alertOrInterventionWrites: string[] = [];
 page.on('request', request => {
  const { pathname } = new URL(request.url());
  if (request.method() === 'POST' && (pathname === '/api/v1/notifications/admin/send' || pathname.startsWith('/api/v1/interventions/staff'))) {
   alertOrInterventionWrites.push(pathname);
  }
 });
 await page.goto('/supervisor-dashboard?tab=students');
 const student = page.getByRole('row').filter({ hasText: 'طالب الأولى' });
 await student.getByRole('button', { name: 'ملف الطالب', exact: true }).click();
 const profile = page.getByRole('dialog', { name: 'طالب الأولى', exact: true });
 await expect(profile.getByRole('heading', { name: 'طالب الأولى', exact: true })).toBeVisible();
 await expect(profile.getByText('first@example.test', { exact: true })).toBeVisible();
 await expect(profile.getByText('مدرسة الأولى', { exact: true })).toBeVisible();
 await expect(profile.getByText('الأول أ', { exact: true })).toBeVisible();
 await expect(profile.getByText('وحدة الاختبارات المدرسية غير مفعّلة في هذا النطاق.', { exact: true })).toBeVisible();
 await expect(profile.getByText('وحدة الحصص الذكية غير مفعّلة في هذا النطاق.', { exact: true })).toBeVisible();
 await expect(profile.getByText(/85%|75%|اختبار تشخيصي|تدخل مدرسي/)).toHaveCount(0);
 await expect(profile.getByRole('button', { name: 'إرسال تنبيه', exact: true })).toHaveCount(0);
 await test.info().attach('supervisor-student-profile', { body: await profile.screenshot(), contentType: 'image/png' });
 await profile.getByRole('button', { name: 'إغلاق ملف الطالب', exact: true }).click();
 await expect(profile).toHaveCount(0);
 await expect(page.getByText(/تم تسجيل تنبيه المتابعة الأكاديمية/)).toHaveCount(0);
 expect(alertOrInterventionWrites).toEqual([]);
});

test('supervisor student profile requests only the selected school and student and changes both 30/60-day queries',async({page})=>{
 await mockRoster(page);
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:contexts.map(context=>context.schoolId==='school-1'?{...context,modules:['SCHOOL_CORE','SCHOOL_ASSESSMENTS','SMART_CLASSROOM']}:context)}));
 const seenTestDays:number[]=[];
 const seenClassroomDays:number[]=[];
 await page.route('**/api/v1/reports/results?*',route=>{
   const query=new URL(route.request().url()).searchParams;
   expect(query.get('schoolId')).toBe('school-1');expect(query.get('studentId')).toBe('student-one');
   const from=Date.parse(query.get('dateFrom')||''),to=Date.parse(query.get('dateTo')||'');
   seenTestDays.push(Math.round((to-from)/86400000)+1);
   return json(route,{items:[{attemptId:'attempt-1',studentId:'student-one',studentName:'طالب الأولى',assessmentId:'exam',assessmentVersion:1,title:'اختبار مدرسي محفوظ',pathId:'p',subjectId:'s',score:30,passed:false,correctAnswers:2,wrongAnswers:2,unanswered:5,timeSpentSeconds:180,finalizedAt:'2026-12-20T12:00:00Z'}],page:1,limit:20,total:1,hasMore:false});
 });
 await page.route('**/api/v1/classroom/teacher/sessions?*',route=>{
   const query=new URL(route.request().url()).searchParams;
   if(!query.has('reportDays'))return route.fallback();
   expect(query.get('schoolId')).toBe('school-1');expect(query.get('studentId')).toBe('student-one');
   const days=Number(query.get('reportDays'));seenClassroomDays.push(days);
   return json(route,{period:{rows:[{studentId:'student-one',studentName:'طالب الأولى',classId:'class-a',className:'الأول أ',subjectId:'s',subjectName:'رياضيات',teacherId:'t',teacherName:'معلم',sessions:2,joined:1,evidenceSessions:1,answered:4,correct:3,unanswered:1}],page:1,hasMore:false,days}});
 });
 await page.goto('/supervisor-dashboard?tab=students');
 await page.getByRole('row').filter({hasText:'طالب الأولى'}).getByRole('button',{name:'ملف الطالب',exact:true}).click();
 const profile=page.getByRole('dialog',{name:'طالب الأولى',exact:true});
 const tests=profile.getByRole('region',{name:'نتائج اختبارات الطالب'});
 const rooms=profile.getByRole('region',{name:'حصص الطالب التفاعلية'});
 await expect(tests.getByText('اختبار مدرسي محفوظ',{exact:true})).toBeVisible();
 await expect(tests.getByText('50%',{exact:true})).toBeVisible();
 await expect(tests.getByText(/الشواهد قليلة/)).toBeVisible();
 await expect(rooms.getByText('75%',{exact:true})).toBeVisible();
 await expect(rooms.getByText(/بعض التقارير القديمة/)).toBeVisible();
 await expect.poll(()=>seenTestDays).toContain(30);
 await expect.poll(()=>seenClassroomDays).toContain(30);
 await profile.getByLabel('فترة ملف الطالب').selectOption('60');
 await expect.poll(()=>seenTestDays).toContain(60);
 await expect.poll(()=>seenClassroomDays).toContain(60);
 await expect(profile.getByText(/المؤشرات من كل النتائج المطابقة/)).toBeVisible();
 await profile.getByRole('button',{name:'إغلاق ملف الطالب',exact:true}).click();
 await expect(profile).toHaveCount(0);
});

test('supervisor overview and selected-school report show scoped results without a legacy CSV', async ({ page }) => {
 await mockRoster(page);
 await page.goto('/supervisor-dashboard?tab=overview');
 await expect(page.getByText('إجمالي طلاب المدرسة')).toBeVisible();
 await expect(page.getByText('متوسط درجات الطلاب')).toBeVisible();
 await expect(page.getByText('محاولات الاختبارات')).toBeVisible();
 await expect(page.getByText('فصول تحت الإشراف')).toBeVisible();

 const secondSchool = 'school-2';
 const finalizedAt = '2026-12-16T08:00:00Z';
 const result = (attemptId: string, studentId: string, studentName: string, earned: 0 | 100): ReportingResult => ({
  attemptId, studentId, studentName, assessmentId: 'assessment-school-2', assessmentVersion: 1,
  title: 'تقييم تركيبي للمدرسة الثانية', pathId: 'path-school-2', subjectId: 'subject-school-2',
  score: earned, passed: earned === 100, correctAnswers: earned === 100 ? 1 : 0,
  wrongAnswers: earned === 0 ? 1 : 0, unanswered: 0, timeSpentSeconds: 20, finalizedAt,
 });
 const overview: ReportingOverview = {
  scope: {
   kind: 'supervisor', schoolId: secondSchool, studentCount: 2, sampledStudentCount: 2, isTruncated: false,
   limits: { students: 100, results: 100, attempts: 100 }, canDetail: true, canExport: false,
  },
  assessment: {
   resultCount: 2, sampledResultCount: 2, resultsTruncated: false, attemptCount: 2, sampledAttemptCount: 2, attemptsTruncated: false,
   averageScore: 50, passed: 1, failed: 1, passRate: 50,
  },
  weakestSkills: [],
 };
 const results: ReportingResultPage = {
  items: [result('attempt-zero', 'student-two', 'طالب الثانية', 0), result('attempt-perfect', 'student-three', 'طالب آخر في المدرسة الثانية', 100)],
  page: 1, limit: 20, total: 2, hasMore: false,
 };
 const requestedSchools: string[] = [];
 const csvRequests: string[] = [];
 const downloads: string[] = [];
 page.on('download', download => downloads.push(download.suggestedFilename()));
 page.on('request', request => {
  if (new URL(request.url()).pathname === '/api/v1/reports/results.csv') csvRequests.push(request.method());
 });
 await page.route('**/api/v1/reports/overview?*', route => {
  const school = new URL(route.request().url()).searchParams.get('schoolId');
  requestedSchools.push(`overview:${school}`);
  return school === secondSchool ? json(route, overview) : route.abort();
 });
 await page.route('**/api/v1/reports/results?*', route => {
  const school = new URL(route.request().url()).searchParams.get('schoolId');
  requestedSchools.push(`results:${school}`);
  return school === secondSchool ? json(route, results) : route.abort();
 });

 await page.goto('/supervisor-dashboard?tab=reports');
 await page.getByLabel('المدرسة', { exact: true }).selectOption(secondSchool);
 await expect(page.getByRole('heading', { name: 'تقارير الأداء في نطاق الإشراف', exact: true })).toBeVisible();
 const openReport = page.getByRole('link', { name: 'فتح التقارير والتحليلات', exact: true });
 await expect(openReport).toHaveAttribute('href', `/reports?schoolId=${secondSchool}`);
 await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);
 await openReport.click();
 await expect(page).toHaveURL(/\/reports\?schoolId=school-2$/);
 await expect(page.getByLabel('مدرسة التقرير', { exact: true })).toHaveValue(secondSchool);
 const zero = page.getByRole('article').filter({ hasText: 'طالب الثانية · تقييم تركيبي للمدرسة الثانية' });
 const perfect = page.getByRole('article').filter({ hasText: 'طالب آخر في المدرسة الثانية · تقييم تركيبي للمدرسة الثانية' });
 await expect(zero.getByText('0%', { exact: true })).toBeVisible();
 await expect(perfect.getByText('100%', { exact: true })).toBeVisible();
 await expect(page.locator('main').getByText('متوسط الدرجة', { exact: true }).locator('..').getByText('50%', { exact: true })).toBeVisible();
 await expect(zero.getByText('50%', { exact: true })).toHaveCount(0);
 expect(requestedSchools).toEqual(expect.arrayContaining(['overview:school-2', 'results:school-2']));
 expect(requestedSchools.every(item => item.endsWith(':school-2'))).toBe(true);
 await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);

 await page.getByRole('button', { name: 'معاينة الطباعة / PDF', exact: true }).click();
 const preview = page.getByRole('dialog', { name: 'تقرير التقييم والأداء المهني', exact: true });
 await expect(preview).toContainText('مدرسة الثانية');
 for (const report of [preview, page.locator('#professional-report-print')]) {
  await expect(report).toContainText('تقتصر الطباعة على المؤشرات الإجمالية');
  await expect(report).toContainText('50%');
  await expect(report).not.toContainText('طالب الثانية');
  await expect(report).not.toContainText('طالب آخر في المدرسة الثانية');
  await expect(report).not.toContainText('تقييم تركيبي للمدرسة الثانية');
  await expect(report.locator('tbody tr')).toHaveCount(0);
 }
 await test.info().attach('supervisor-selected-school-report', { body: await preview.screenshot(), contentType: 'image/png' });
 expect(csvRequests).toEqual([]);
 expect(downloads).toEqual([]);
});

test('supervisor live sessions and monitoring tabs render honest states', async ({ page }) => {
 await mockRoster(page);
 // Live Sessions (Honest empty state)
 await page.goto('/supervisor-dashboard?tab=live-sessions');
 await expect(page.getByText('الحصص التفاعلية المباشرة')).toBeVisible();
 await expect(page.getByText('لا توجد حصص تفاعلية في القائمة لهذه المدرسة.')).toBeVisible();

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
 const liveSession = page.getByRole('article').filter({ hasText: '2026-11-24 • الحصة 1' });
 await expect(liveSession.getByRole('heading', { name: 'حصة تفاعلية داخل المنصة', exact: true })).toBeVisible();
 await expect(liveSession.getByText('مباشرة الآن', { exact: true })).toBeVisible();
 await expect(liveSession.getByRole('link', { name: 'فتح شاشة المتابعة الآمنة' })).toBeVisible();

 // Live Monitoring (reflects active session from above)
 await page.goto('/supervisor-dashboard?tab=live-monitoring');
 await expect(page.getByRole('heading', { name: 'مراقبة الحصص النشطة' })).toBeVisible();
 await expect(page.getByText('1 حصة نشطة')).toBeVisible();

 // Live Monitoring (empty state when no active sessions)
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) => json(route, { sessions: [] }));
 await page.reload();
 await expect(page.getByText('0 حصة نشطة')).toBeVisible();
 await expect(page.getByText('لا توجد حصص نشطة الآن.')).toBeVisible();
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
 await expect(page.getByText('لا توجد حصص تفاعلية في القائمة لهذه المدرسة.')).not.toBeVisible();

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
     status: 'scheduled',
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
  } satisfies { sessions: ClassroomSession[] }),
 );
 await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
 const recoveredSession = page.getByRole('article').filter({ hasText: '2026-11-25 • الحصة 2' });
 await expect(recoveredSession.getByRole('heading', { name: 'حصة تفاعلية داخل المنصة', exact: true })).toBeVisible();
 await expect(recoveredSession.getByText('مجدولة', { exact: true })).toBeVisible();
 await expect(page.getByRole('alert')).not.toBeVisible();
});

test('supervisor skills map renders honest empty state when no skills data', async ({ page }) => {
 await mockRoster(page);
 await page.goto('/supervisor-dashboard?tab=skills');
 const schoolId = 'school-1';
 const emptyOverview: ReportingOverview = {
  scope: {
   kind: 'supervisor', schoolId, studentCount: 1, sampledStudentCount: 1, isTruncated: false,
   limits: { students: 100, results: 100, attempts: 100 }, canDetail: true, canExport: false,
  },
  assessment: {
   resultCount: 0, sampledResultCount: 0, resultsTruncated: false, attemptCount: 0, sampledAttemptCount: 0,
   attemptsTruncated: false, averageScore: 0, passed: 0, failed: 0, passRate: 0,
  },
  weakestSkills: [],
 };
 const emptyResults: ReportingResultPage = { items: [], page: 1, limit: 20, total: 0, hasMore: false };
 await page.route('**/api/v1/reports/overview?*', route => json(route, emptyOverview));
 await page.route('**/api/v1/reports/results?*', route => json(route, emptyResults));
 await expect(page.getByRole('heading', { name: 'المهارات في نطاق الإشراف', exact: true })).toBeVisible();
 const link = page.getByRole('link', { name: 'فتح التقارير والتحليلات', exact: true });
 await expect(link).toHaveAttribute('href', `/reports?schoolId=${schoolId}`);
 await link.click();
 await expect(page.getByLabel('مدرسة التقرير', { exact: true })).toHaveValue(schoolId);
 await expect(page.getByRole('heading', { name: 'أضعف المهارات في العينة', exact: true })).toBeVisible();
 await expect(page.getByText('لا توجد مهارة تحقق شرط الأدلة والضعف في العينة الحالية.', { exact: true })).toBeVisible();
});

test('supervisor leaves Exams for Live Monitoring without reloading', async ({ page }) => {
 await mockRoster(page);
 await page.route('**/api/v1/assessments?*', route => json(route, {
  items: [{ id: 'assess-01', code: 'AS-01', title: 'اختبار تجريبي قياس', kind: 'normal', workflowStatus: 'approved', isPublished: true }],
 }));

 await page.goto('/supervisor-dashboard?tab=tests');
 await expect(page.getByText('اختبار تجريبي قياس', { exact: true })).toBeVisible();
 await expect(page.getByRole('button', { name: /توليد من PDF/ })).toHaveCount(0);
 const nav = page.getByRole('navigation', { name: 'أقسام لوحة المشرف' });
 const exams = nav.getByRole('button', { name: 'الاختبارات والتحليل', exact: true });
 const monitoring = nav.getByRole('button', { name: 'المراقبة الحية', exact: true });
 await expect(exams).toHaveAttribute('aria-current', 'page');
 await monitoring.click();
 await expect(page).toHaveURL(/\/supervisor-dashboard\?tab=live-monitoring$/);
 await expect(monitoring).toHaveAttribute('aria-current', 'page');
 await expect(page.getByRole('heading', { name: 'مراقبة الحصص النشطة', exact: true })).toBeVisible();
 await expect(page.getByText('اختبار تجريبي قياس', { exact: true })).toHaveCount(0);
});

test('supervisor all 7 tabs display truthful data, functional panels, and respect school isolation', async ({ page }) => {
 await mockRoster(page);
 await page.route('**/api/v1/assessments?*', (route) => {
  const kind=new URL(route.request().url()).searchParams.get('kind');
  const items=[
    { id: 'assess-01', code: 'AS-01', title: 'اختبار تجريبي قياس', kind: 'normal', normalMode:'exam', workflowStatus: 'approved', isPublished: true },
    { id: 'assess-02', code: 'AS-02', title: 'محاكي الوزارة الشامل', kind: 'mock', workflowStatus: 'approved', isPublished: true },
  ].filter(item=>!kind||item.kind===kind);
  return json(route,{items,hasMore:false});
 });
 await page.route('**/api/v1/classroom/teacher/sessions**', (route) =>
  json(route, {
   sessions: [
    {
     id: 'sess-01',
     schoolId: 'school-1',
     classId: 'class-a',
     subjectId: 'subj-1',
     teacherId: 'teacher-1',
     status: 'scheduled',
     day: '2026-11-26',
     period: 1,
     publishedMode: 'single',
     activeBatchId: '',
     activeQuestionOrdinal: null,
     pinExpiresAt: '',
     revision: 1,
     startedAt: null,
     endedAt: null,
     createdAt: '2026-11-25T08:00:00Z',
     updatedAt: '2026-11-25T08:00:00Z',
    },
   ],
  } satisfies { sessions: ClassroomSession[] }),
 );

 // 1. Overview Tab
 await page.goto('/supervisor-dashboard?tab=overview');
 await expect(page.getByRole('heading', { name: 'لوحة الإشراف' })).toBeVisible();
 await expect(page.getByText('85%')).toBeVisible();

 // 2. Students Tab & Student Profile
 const nav = page.getByRole('navigation', { name: 'أقسام لوحة المشرف' });
 await nav.locator('summary', { hasText: 'الطلاب والحصص' }).click();
 await nav.getByRole('button', { name: 'تعلم الطلاب وجاهزيتهم' }).click();
 const student = page.getByRole('row').filter({ hasText: 'طالب الأولى' });
 await student.getByRole('button', { name: 'ملف الطالب', exact: true }).click();
 const profile = page.getByRole('dialog', { name: 'طالب الأولى', exact: true });
 await expect(profile.getByRole('heading', { name: 'طالب الأولى', exact: true })).toBeVisible();
 await profile.getByRole('button', { name: 'إغلاق ملف الطالب', exact: true }).click();
 await expect(profile).toHaveCount(0);

 // 3. Live Sessions Tab
 await nav.getByRole('button', { name: 'الحصص المباشرة' }).click();
 await expect(page.getByRole('heading', { name: 'الحصص التفاعلية المباشرة' })).toBeVisible();
 const scheduledSession = page.getByRole('article').filter({ hasText: '2026-11-26 • الحصة 1' });
 await expect(scheduledSession.getByRole('heading', { name: 'حصة تفاعلية داخل المنصة', exact: true })).toBeVisible();
 await expect(scheduledSession.getByText('مجدولة', { exact: true })).toBeVisible();

 // 4. Tests Tab & Filtering
 await nav.locator('summary', { hasText: 'الاختبارات والمراقبة' }).click();
 await nav.getByRole('button', { name: 'الاختبارات والتحليل' }).click();
 await expect(page.getByText('اختبار تجريبي قياس')).toBeVisible();
 await expect(page.getByText('محاكي الوزارة الشامل')).toBeVisible();
 await page.getByRole('button', { name: 'محاكيات مدرسية' }).click();
 await expect(page.getByText('محاكي الوزارة الشامل')).toBeVisible();
 await expect(page.getByText('اختبار تجريبي قياس')).not.toBeVisible();
 await page.getByRole('button', { name: /الكل/ }).first().click();
 await expect(page.getByText('اختبار تجريبي قياس')).toBeVisible();

 // 5. Live Monitoring Tab
 await nav.getByRole('button', { name: 'المراقبة الحية' }).click();
 await expect(page.getByRole('heading', { name: 'مراقبة الحصص النشطة' })).toBeVisible();
 await expect(page.getByText('0 حصة نشطة')).toBeVisible();

 // 6. Skills Tab
 await nav.locator('summary', { hasText: 'المهارات والتقارير' }).click();
 await nav.getByRole('button', { name: 'خريطة المهارات' }).click();
 const scopedReport = page.getByRole('link', { name: 'فتح التقارير والتحليلات', exact: true });
 await expect(page.getByRole('heading', { name: 'المهارات في نطاق الإشراف', exact: true })).toBeVisible();
 await expect(scopedReport).toHaveAttribute('href', '/reports?schoolId=school-1');

 // 7. Reports Tab routes to the canonical report
 await nav.getByRole('button', { name: 'تقارير الأداء' }).click();
 await expect(page.getByRole('heading', { name: 'تقارير الأداء في نطاق الإشراف', exact: true })).toBeVisible();
 await expect(scopedReport).toHaveAttribute('href', '/reports?schoolId=school-1');
 await expect(page.getByRole('button', { name: /CSV/ })).toHaveCount(0);

 // School Switch Isolation
 await page.getByLabel('المدرسة').selectOption('school-2');
 await nav.locator('summary', { hasText: 'الطلاب والحصص' }).click();
 await nav.getByRole('button', { name: 'تعلم الطلاب وجاهزيتهم' }).click();
 await expect(page.getByText('طالب الثانية')).toBeVisible();
 await expect(page.getByText('طالب الأولى')).toHaveCount(0);
});

for (const width of [390, 820, 1440]) {
  test(`class-scoped supervisor overview and reports union render without 403 or overflow at ${width}px RTL`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await auth(page);
    await page.route('**/api/v1/schools/context', (route) => json(route, { contexts: [contexts[0]] }));
    await page.route('**/api/v1/schools/school-1/classes?*', (route) =>
      json(route, {
        classes: [
          { id: 'class-a', schoolId: 'school-1', code: 'A', name: 'الأول أ', status: 'active' },
          { id: 'class-b', schoolId: 'school-1', code: 'B', name: 'الأول ب', status: 'active' },
        ],
        pagination: { page: 1, limit: 100, total: 2, totalPages: 1 },
      }),
    );

    const overviewRequests: string[] = [];
    const forbiddenStatuses: number[] = [];
    page.on('response', (res) => {
      if (res.status() === 403) forbiddenStatuses.push(res.status());
    });

    await page.route('**/api/v1/reports/overview?*', (route) => {
      const url = new URL(route.request().url());
      const cls = url.searchParams.get('classId') || '';
      overviewRequests.push(`${url.searchParams.get('schoolId') || ''}:${cls}`);
      if (cls === 'class-a') {
        return json(route, {
          scope: { kind: 'supervisor', schoolId: 'school-1', classId: 'class-a', studentCount: 1, sampledStudentCount: 1, isTruncated: false, limits: { students: 500, results: 2000, attempts: 3000 }, canDetail: true, canExport: false },
          assessment: { resultCount: 1, sampledResultCount: 1, resultsTruncated: false, attemptCount: 1, sampledAttemptCount: 1, attemptsTruncated: false, averageScore: 90, passed: 1, failed: 0, passRate: 100 },
          weakestSkills: [],
        } satisfies ReportingOverview);
      }
      return json(route, {
        scope: { kind: 'supervisor', schoolId: 'school-1', studentCount: 2, sampledStudentCount: 2, isTruncated: false, limits: { students: 500, results: 2000, attempts: 3000 }, canDetail: true, canExport: false },
        assessment: { resultCount: 2, sampledResultCount: 2, resultsTruncated: false, attemptCount: 2, sampledAttemptCount: 2, attemptsTruncated: false, averageScore: 75, passed: 2, failed: 0, passRate: 100 },
        weakestSkills: [],
      } satisfies ReportingOverview);
    });

    await page.route('**/api/v1/reports/results?*', (route) => {
      const cls = new URL(route.request().url()).searchParams.get('classId') || '';
      const allItems: ReportingResult[] = [
        { attemptId: 'att-a', studentId: 'stu-a', studentName: 'طالب الأول أ', assessmentId: 'asm-1', assessmentVersion: 1, title: 'تقييم الفصل أ', pathId: 'p1', subjectId: 's1', score: 90, passed: true, correctAnswers: 9, wrongAnswers: 1, unanswered: 0, timeSpentSeconds: 60, finalizedAt: '2026-12-18T10:00:00Z' },
        { attemptId: 'att-b', studentId: 'stu-b', studentName: 'طالب الأول ب', assessmentId: 'asm-1', assessmentVersion: 1, title: 'تقييم الفصل ب', pathId: 'p1', subjectId: 's1', score: 60, passed: true, correctAnswers: 6, wrongAnswers: 4, unanswered: 0, timeSpentSeconds: 70, finalizedAt: '2026-12-18T11:00:00Z' },
      ];
      const items = cls === 'class-a' ? [allItems[0]] : allItems;
      return json(route, { items, page: 1, limit: 20, total: items.length, hasMore: false } satisfies ReportingResultPage);
    });

    await page.goto('/supervisor-dashboard?tab=overview');
    await expect(page.locator('main').getByText('75%', { exact: true })).toBeVisible();
    await expect(page.getByText('فصول تحت الإشراف').locator('..')).toContainText('2');
    expect(overviewRequests).toContain('school-1:');
    expect(forbiddenStatuses).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await page.goto('/reports?schoolId=school-1');
    await expect(page.getByText('طالب الأول أ · تقييم الفصل أ')).toBeVisible();
    await expect(page.getByText('طالب الأول ب · تقييم الفصل ب')).toBeVisible();
    await expect(page.locator('main').getByText('75%', { exact: true })).toBeVisible();
    expect(forbiddenStatuses).toEqual([]);

    await page.getByLabel('فصل التقرير').selectOption('class-a');
    await expect(page.getByText('طالب الأول أ · تقييم الفصل أ')).toBeVisible();
    await expect(page.getByText('طالب الأول ب · تقييم الفصل ب')).toHaveCount(0);
    await expect(page.locator('main').getByText('متوسط الدرجة', { exact: true }).locator('..').getByText('90%', { exact: true })).toBeVisible();

    await page.getByLabel('فصل التقرير').selectOption('');
    await expect(page.getByText('طالب الأول ب · تقييم الفصل ب')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('class-scoped supervisor overview and reports surface honest Arabic alert on 403 and recover on retry', async ({ page }) => {
  await auth(page);
  await page.route('**/api/v1/schools/context', (route) => json(route, { contexts: [contexts[0]] }));
  await page.route('**/api/v1/schools/school-1/classes?*', (route) =>
    json(route, { classes: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 1 } }),
  );
  let deny = true;
  await page.route('**/api/v1/reports/overview?*', (route) =>
    deny
      ? json(route, { message: 'Forbidden' }, 403)
      : json(route, {
          scope: { kind: 'supervisor', schoolId: 'school-1', studentCount: 3, sampledStudentCount: 3, isTruncated: false, limits: { students: 500, results: 2000, attempts: 3000 }, canDetail: true, canExport: false },
          assessment: { resultCount: 1, sampledResultCount: 1, resultsTruncated: false, attemptCount: 1, sampledAttemptCount: 1, attemptsTruncated: false, averageScore: 88, passed: 1, failed: 0, passRate: 100 },
          weakestSkills: [],
        }),
  );
  await page.route('**/api/v1/reports/results?*', (route) =>
    deny
      ? json(route, { message: 'Forbidden' }, 403)
      : json(route, { items: [], page: 1, limit: 20, total: 0, hasMore: false }),
  );

  await page.goto('/supervisor-dashboard?tab=overview');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('ليس لديك صلاحية للوصول إلى تقارير هذا النطاق أو الفصل.');
  deny = false;
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('88%', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  deny = true;
  await page.goto('/reports?schoolId=school-1');
  await expect(page.getByRole('alert')).toContainText('ليس لديك صلاحية للوصول إلى تقارير هذا النطاق أو الفصل.');
});

test('dual-role supervisor with student role opens school reports instead of failing with student-mode 403', async ({ page }) => {
  await page.route('**/api/v1/auth/me', (route) =>
    json(route, { user: { ...supervisor, roles: ['student', 'supervisor'] } }),
  );
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/schools/context', (route) => json(route, { contexts: [contexts[0]] }));
  await page.route('**/api/v1/schools/school-1/classes?*', (route) =>
    json(route, { classes: [{ id: 'class-a', schoolId: 'school-1', code: 'A', name: 'الأول أ', status: 'active' }], pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } }),
  );
  const requestedUrls: string[] = [];
  await page.route('**/api/v1/reports/overview*', (route) => {
    const url = new URL(route.request().url());
    requestedUrls.push(url.search);
    if (!url.searchParams.get('schoolId')) return json(route, { message: 'Forbidden' }, 403);
    return json(route, {
      scope: { kind: 'supervisor', schoolId: 'school-1', studentCount: 1, sampledStudentCount: 1, isTruncated: false, limits: { students: 500, results: 2000, attempts: 3000 }, canDetail: true, canExport: false },
      assessment: { resultCount: 1, sampledResultCount: 1, resultsTruncated: false, attemptCount: 1, sampledAttemptCount: 1, attemptsTruncated: false, averageScore: 95, passed: 1, failed: 0, passRate: 100 },
      weakestSkills: [],
    } satisfies ReportingOverview);
  });
  await page.route('**/api/v1/reports/results*', (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.get('schoolId')) return json(route, { message: 'Forbidden' }, 403);
    return json(route, { items: [], page: 1, limit: 20, total: 0, hasMore: false } satisfies ReportingResultPage);
  });

  await page.goto('/reports?schoolId=school-1');
  await expect(page.getByLabel('مدرسة التقرير', { exact: true })).toHaveValue('school-1');
  await expect(page.getByText('95%', { exact: true }).first()).toBeVisible();
  expect(requestedUrls.every((search) => search.includes('schoolId=school-1'))).toBe(true);
});


test('school contract hides disabled classroom and assessment features without fetching them',async({page})=>{
 await mockRoster(page);
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[{...contexts[0],modules:['SCHOOL_CORE']}]}));
 let classroomReads=0,assessmentReads=0;
 await page.route('**/api/v1/classroom/teacher/sessions**',route=>{classroomReads++;return json(route,{sessions:[]});});
 await page.route('**/api/v1/assessments?*',route=>{assessmentReads++;return json(route,{items:[]});});
 await page.goto('/supervisor-dashboard?tab=live-monitoring');
 await expect(page.getByText('هذه الميزة غير مشمولة في عقد المدرسة الحالي.')).toBeVisible();
 await expect(page.getByRole('button',{name:'المراقبة الحية',exact:true})).toBeDisabled();
 await page.goto('/supervisor-dashboard?tab=tests');
 await expect(page.getByText('هذه الميزة غير مشمولة في عقد المدرسة الحالي.')).toBeVisible();
 expect(classroomReads).toBe(0);expect(assessmentReads).toBe(0);
});
