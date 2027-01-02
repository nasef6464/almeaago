import { expect, test } from '@playwright/test';

const schools = [
  {
    schoolId: 'school-a',
    schoolName: 'مدرسة النور الأهلية',
    assignments: [
      { id: 'asg-a1', classId: 'class-a1', className: 'الصف الأول (أ)', subjectId: 'math', subjectName: 'الرياضيات' },
      { id: 'asg-a2', classId: 'class-a2', className: 'الصف الثاني (ب)', subjectId: 'math', subjectName: 'الرياضيات' },
    ],
  },
  {
    schoolId: 'school-b',
    schoolName: 'مدرسة البيان النموذجية',
    assignments: [
      { id: 'asg-b1', classId: 'class-b1', className: 'الصف الثالث (ج)', subjectId: 'math', subjectName: 'الرياضيات' },
    ],
  },
];

test('TeacherCertificateModal binds student by ID/class, resets on school switch & delayed roster, and preserves informal printable label', async ({ page },testInfo) => {
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: { id: 'teacher-1', name: 'أ. سالم الشهري', email: 'salem@example.invalid', roles: ['teacher'] },
        csrfToken: 'csrf-cert',
      }),
    }),
  );

  await page.route('**/api/v1/schools/teacher-workspace', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ personas: { platformTrainer: false, schoolTeacher: true }, schools }),
    }),
  );

  await page.route('**/api/v1/schools/school-a/roster*', (route) => {
    const classId = new URL(route.request().url()).searchParams.get('classId');
    const members =
      classId === 'class-a2'
        ? [{ userId: 'stu-a-2', name: 'فيصل الحربي', roles:['student'],status:'active', classIds: ['class-a2'] }]
        : [];
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        members,
        pagination: { page: 1, limit: 20, total: members.length, totalPages: members.length?1:0 },
      }),
    });
  });

  await page.route('**/api/v1/schools/school-b/roster*', async (route) => {
    await new Promise((r) => setTimeout(r, 400));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        members: [
          { userId: 'stu-b-1', name: 'ماجد الدوسري', roles:['student'],status:'active', classIds: ['class-b1'] },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      }),
    });
  });

  await page.route('**/api/v1/assessments*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }),
  );
  await page.route('**/api/v1/learning/evidence*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        source: 'school_assessment',
        subjectId: 'math',
        days: 30,
        policy: { minimumAnswers: 5, supportBelow: 60, readyFrom: 80 },
        coverage: 'school_scoped_students',
        total: 0,
        filteredTotal: 0,
        page: 1,
        limit: 30,
        summary: { unmeasured: 0, insufficient: 0, support: 0, developing: 0, ready: 0 },
        students: [],
      }),
    }),
  );

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/school-teacher-dashboard?schoolId=school-a');
  await expect(page.getByTestId('teacher-workspace')).toBeVisible();

  await page.getByRole('button', { name: /شهادة|إصدار شهادة/ }).first().click();

  const cert = page.locator('#printable-certificate');
  await expect(cert).toBeVisible();
  // Teacher must choose, never implicitly award the first loaded student.
  const select=page.getByLabel('اختيار الطالب المكرم');
  await page.getByLabel('الفصل في قالب التقدير').selectOption('class-a2');
  await expect(select).toHaveValue('');
  await expect(page.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
  await select.selectOption('stu-a-2');
  // Binds actual class, not assignments[0].
  await expect(cert).toContainText('فيصل الحربي');
  await expect(cert).toContainText('الصف الثاني (ب)');
  await expect(cert).toContainText('مدرسة النور الأهلية');
  await expect(cert).toContainText('قالب تقدير يدوي غير معتمد أو مسجل');
  await expect(cert).not.toContainText('الاعتماد المدرسي');
  await expect(cert).not.toContainText('تمنح إدارة المدرسة ومنصة المئة');
  await expect(page.getByRole('link',{name:/واتساب/})).toHaveCount(0);

  // Close, switch to School B (delayed roster), and verify School A student is never retained
  await page.getByRole('button', { name: 'إغلاق', exact:true }).click();
  await page.getByLabel('المدرسة الحالية').selectOption('school-b');
  await page.getByRole('button', { name: /شهادة|إصدار شهادة/ }).first().click();

  await expect(cert).not.toContainText('فيصل الحربي');
  await expect(select).toHaveValue('');
  await expect(page.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
  await select.selectOption('stu-b-1');
  await expect(cert).toContainText('ماجد الدوسري');
  await expect(cert).toContainText('الصف الثالث (ج)');
  await expect(cert).toContainText('مدرسة البيان النموذجية');

  // Copy is local only; no WhatsApp navigation or claim of sending.
  await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{(window as unknown as {__copied:string}).__copied=text}}})});
  await page.getByRole('button',{name:'نسخ نص تهنئة للواتساب'}).click();
  await expect(page.getByRole('status').filter({hasText:'تم نسخ المسودة. لم تُرسل.'})).toBeVisible();
  const copied=await page.evaluate(()=>(window as unknown as {__copied:string}).__copied);
  expect(copied).toContain('ماجد الدوسري');expect(copied).not.toContain('فيصل الحربي');
  const paper=page.locator('#teacher-appreciation-print');
  // Alert/disclaimer computed colors must be identical in light and dark
  // print: dark remaps amber-800/900 text and amber-50 panels to pale tints.
  const alert=paper.getByText('قالب تقدير يدوي غير معتمد أو مسجل',{exact:true});
  for(const dark of [false,true]){
    await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
    await page.emulateMedia({media:'print'});
    await expect(alert).toHaveCSS('color','rgb(120, 53, 15)'); // amber-900
    await expect(alert).toHaveCSS('background-color','rgb(255, 251, 235)'); // amber-50
    await expect(paper.getByText('مدرسة البيان النموذجية',{exact:true})).toHaveCSS('color','rgb(146, 64, 14)'); // amber-800
    await page.emulateMedia({media:'screen'});
  }
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await page.emulateMedia({media:'print'});
  await expect(paper.locator('article')).toHaveCSS('background-color','rgb(255, 255, 255)');
  await expect(paper.locator('article')).toHaveCSS('color','rgb(30, 41, 59)');
  await expect(paper).toBeVisible();await expect(paper).toContainText('قالب تقدير يدوي غير معتمد أو مسجل');
  await expect(paper).not.toContainText('فيصل الحربي');
  await page.pdf({path:testInfo.outputPath('manual-appreciation.pdf'),format:'A4'});
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>document.documentElement.classList.remove('dark'));
  // Verify print trigger & 390px RTL overflow
  await page.evaluate(() => {
    (window as unknown as { __printed?: boolean }).__printed = false;
    window.print = () => {
      (window as unknown as { __printed?: boolean }).__printed = true;
    };
  });
  await page.getByRole('button', { name: 'طباعة قالب التقدير' }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed?: boolean }).__printed)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasOverflow).toBe(false);
});

test('manual appreciation fails closed on roster error, retries, and closes across a school history change', async({page})=>{
 await page.route('**/api/v1/auth/me',r=>r.fulfill({json:{user:{id:'teacher-1',name:'معلم اختبار',roles:['teacher'],email:'teacher@example.invalid'},csrfToken:'test'}}));
 await page.route('**/api/v1/schools/teacher-workspace',r=>r.fulfill({json:{personas:{platformTrainer:false,schoolTeacher:true},schools}}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>r.fulfill({json:{sessions:[]}}));
 await page.route('**/api/v1/assessments*',r=>r.fulfill({json:{items:[]}}));
 let failed=true;
 await page.route('**/api/v1/schools/*/roster?*',r=>{
  if(failed)return r.fulfill({status:503,json:{message:'fixture unavailable'}});
  const classId=new URL(r.request().url()).searchParams.get('classId');
  const members=classId==='class-a1'?[{userId:'student-a',name:'طالب حقيقي من القائمة',classIds:['class-a1'],roles:['student'],status:'active'}]:[];
  return r.fulfill({json:{members,pagination:{page:1,limit:20,total:members.length,totalPages:members.length?1:0}}});
 });
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=certificates');
 await page.getByRole('button',{name:/فتح قالب شهادة تقدير/}).click();
 const dialog=page.getByRole('dialog',{name:'قالب شهادة تقدير صفي'});
 await dialog.getByLabel('الفصل في قالب التقدير').selectOption('class-a1');
 await expect(dialog.getByRole('alert')).toContainText('تعذر تحميل القائمة');
 await expect(dialog.getByLabel('اختيار الطالب المكرم')).toBeDisabled();
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
 await expect(dialog.getByRole('textbox')).toHaveCount(0);
 failed=false;
 await dialog.getByRole('button',{name:'إعادة المحاولة'}).click();
 await dialog.getByLabel('اختيار الطالب المكرم').selectOption('student-a');
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeEnabled();
 const goSchool=async(id:string)=>page.evaluate(school=>{const url=new URL(location.href);url.searchParams.set('schoolId',school);history.pushState(history.state,'',url);dispatchEvent(new PopStateEvent('popstate',{state:history.state}))},id);
 await goSchool('school-b');await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-b');
 await expect(dialog).toHaveCount(0);await expect(page.locator('#teacher-appreciation-print')).toHaveCount(0);
 await goSchool('school-a');await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-a');await expect(dialog).toHaveCount(0);
});
