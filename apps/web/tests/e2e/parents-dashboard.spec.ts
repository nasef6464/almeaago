import AxeBuilder from '@axe-core/playwright';
import{expect,test,type Page,type Route}from'@playwright/test';

const parent={id:'parent-1',email:'parent@example.com',name:'ولي أمر',status:'active',avatarUrl:'',emailVerified:true,role:'parent',roles:['parent']};

function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}
async function auth(page:Page){
 await page.route('**/api/v1/auth/me',route=>json(route,{user:parent}));
 await page.route('**/api/v1/parents/linked-students/recently-unlinked',route=>json(route,{items:[]}));
}

const result={
 attemptId:'attempt-1',assessmentId:'assessment-1',assessmentVersion:2,title:'اختبار الكمي',
 attemptNumber:1,score:68,totalQuestions:20,correctAnswers:13,wrongAnswers:6,unanswered:1,
 passed:true,timeSpentSeconds:720,finalizedAt:'2026-09-26T10:00:00Z',
};
const weak={pathId:'path-1',subjectId:'subject-1',skillId:'skill-1',skillName:'النسبة والتناسب',mastery:42,status:'weak',attempts:2,evidenceCount:5,recommendedAction:'خطة علاج عاجلة: شرح + تدريب + اختبار موجه',lastEvidenceAt:new Date(Date.now()-7*86400000).toISOString()};
const dashboard={
 children:[{
  studentId:'student-1',name:'سارة',avatarUrl:'',schoolIds:['school-1'],weeklyStudyMinutes:24,
  weeklyAssessmentCount:2,weeklyAverageScore:71.5,recentResults:[result],weakSkills:[weak],
  nextAction:'خطة علاج عاجلة: شرح + تدريب + اختبار موجه',
 }],
 summary:{totalChildren:1,visibleChildren:1,weeklyAssessmentCount:2,weeklyAverageScore:71.5,weakSkills:1},
 page:1,limit:20,hasMore:false,
};

async function openParentFollowup(page: Page) {
 await auth(page);
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/parents/dashboard?**',route=>json(route,dashboard));
 await page.route('**/api/v1/parents/children/student-1/results?**',route=>json(route,{items:[result],page:1,limit:20,hasMore:false}));
 await page.route('**/api/v1/parents/weekly-report?**',route=>json(route,{periodStart:'2026-09-19T12:00:00Z',periodEnd:'2026-09-26T12:00:00Z',children:[{studentId:'student-1',name:'سارة',avatarUrl:'',schoolIds:['school-1'],assessmentCount:2,averageScore:71.5,studyMinutes:24,weakSkills:[weak],nextAction:weak.recommendedAction}],page:1,limit:20,hasMore:false}));

 await page.goto('/parent-dashboard');
}

test('parent follow-up identifies the active section and has accessible results and skills', async ({ page }) => {
  await openParentFollowup(page);
  const nav = page.getByRole('navigation', { name: 'أقسام لوحة ولي الأمر' });
  for (const [name, content] of [['نتائج الأبناء', 'اختبار الكمي'], ['المهارات الضعيفة', 'أداء يحتاج متابعة في السجل · 5 أدلة قياس']]) {
    const button = nav.getByRole('button', { name, exact: true });
    await button.focus();
    await button.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(nav.getByRole('button', { pressed: true })).toHaveCount(1);
    await expect(page.getByText(content, { exact: true })).toBeVisible();
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(scan.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  }
});

test('weak-skill evidence and score are fully opaque during panel entry', async ({ page }) => {
  await openParentFollowup(page);
  await page.getByRole('button', { name: 'المهارات الضعيفة', exact: true }).click();
  const evidence = page.getByText('أداء يحتاج متابعة في السجل · 5 أدلة قياس', { exact: true });
  await expect(evidence).toBeVisible();
  const opacity = await evidence.evaluate(async label => {
    const panel = label.closest('section')!;
    // Hold the entry animation at a reproducible frame instead of racing axe
    // against the animation's wall-clock duration.
    for (const animation of panel.getAnimations()) {
      animation.pause();
      await animation.ready;
      animation.currentTime = 45;
    }
    return getComputedStyle(panel).opacity;
  });
  expect(opacity).toBe('1');
  await expect(page.getByText('42%', { exact: true })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('parent dashboard shows only canonical linked-child summary and deterministic next action',async({page})=>{
 await openParentFollowup(page);
 await expect(page.getByRole('heading',{name:'متابعة الأبناء ببساطة'})).toBeVisible();
 await expect(page.getByRole('button',{name:'التقرير',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'وصول سريع لولي الأمر'})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'الإشعارات والملخصات'})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'الملف الشخصي'})).toHaveCount(0);
 await expect(page.getByTestId('parent-child-card')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'سارة',exact:true})).toBeVisible();
 await expect(page.getByText('راجع المهارة ثم أعد قياسها؛ لا يكفي هذا السجل للحكم على الجاهزية.',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('student-other')).toHaveCount(0);

 await page.getByRole('button',{name:'نتائج الأبناء'}).click();
 await expect(page.getByText('اختبار الكمي')).toBeVisible();
 await expect(page.getByText('68%')).toBeVisible();
 await expect(page.getByText(/مفاتيح الإجابة/)).toBeVisible();

 await page.getByRole('button',{name:'المهارات الضعيفة'}).click();
 await expect(page.getByText('النسبة والتناسب')).toBeVisible();
 await expect(page.getByText('42%')).toBeVisible();

 await page.getByRole('button',{name:'تقرير الأسبوع',exact:true}).click();
 await expect(page.getByRole('heading',{name:'التقرير الأسبوعي المبسط'})).toBeVisible();
 await expect(page.locator('section[aria-label="التقرير الأسبوعي للأبناء"]').getByText(/يُحسب المتوسط من اختبارات آخر 7 أيام فقط/)).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/parent-dashboard-mobile.png',fullPage:true});
});

test('parent dashboard has an explicit empty state when no active linked child exists',async({page})=>{
 await auth(page);
 await page.route('**/api/v1/parents/dashboard?**',route=>json(route,{children:[],summary:{totalChildren:0,visibleChildren:0,weeklyAssessmentCount:0,weeklyAverageScore:0,weakSkills:0},page:1,limit:20,hasMore:false}));
 await page.goto('/parent-dashboard');
 await expect(page.getByRole('heading',{name:'لا يوجد أبناء مرتبطون بالحساب'})).toBeVisible();
 await expect(page.getByText(/لا تعرض هذه الصفحة أي طالب خارج العلاقات المعتمدة/)).toBeVisible();
});


test('desktop parent follow-up stays observer-only and preserves canonical Learning actions',async({page})=>{
 await page.addInitScript(()=>{
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{(window as unknown as {__parentCopied?:string}).__parentCopied=text}}});
 });
 await auth(page);
 await page.setViewportSize({width:1365,height:900});
 let parentMutations=0;
 page.on('request',req=>{if(req.url().includes('/api/v1/parents/')&&req.method()!=='GET')parentMutations++});
 await page.route('**/api/v1/parents/dashboard?**',route=>json(route,dashboard));
 await page.route('**/api/v1/parents/weekly-report?**',route=>json(route,{periodStart:'2026-09-21T12:00:00Z',periodEnd:'2026-09-28T12:00:00Z',children:[{studentId:'student-1',name:'سارة',avatarUrl:'',schoolIds:['school-1'],assessmentCount:2,averageScore:71.5,studyMinutes:24,weakSkills:[weak],nextAction:weak.recommendedAction}],page:1,limit:20,hasMore:false}));
 await page.goto('/parent-dashboard');
 await expect(page.getByRole('button',{name:'التقرير',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'وصول سريع لولي الأمر'})).toHaveCount(0);
 await expect(page.getByTestId('parent-follow-up-plan')).toContainText('الخطوة 1');
 await expect(page.getByTestId('parent-follow-up-plan')).toContainText("راجع المهارة ثم أعد قياسها");
 await expect(page.getByTestId('parent-follow-up-plan')).toContainText('الدليل الحالي: 5');
 await page.getByRole('button',{name:'تقرير الأسبوع',exact:true}).click();
 await expect(page.getByTestId('weekly-report-period')).toContainText('سبتمبر');
 await page.getByRole('button',{name:'نسخ ملخص الأسبوع'}).click();
 await expect(page.getByRole('button',{name:'تم نسخ الملخص'})).toBeVisible();
 const copied=await page.evaluate(()=>(window as unknown as {__parentCopied?:string}).__parentCopied||'');
 expect(copied).toContain('ملخص متابعة ولي الأمر');
 expect(copied).toContain('سارة');
 expect(copied).toContain("راجع المهارة ثم أعد قياسها");
 expect(copied).not.toContain('student@');
 expect(parentMutations).toBe(0);
 await page.screenshot({path:'test-results/parent-dashboard-desktop-follow-up.png',fullPage:true});
});

test("parent does not infer skill level from small or stale evidence",async({page})=>{
 await auth(page);
 const questionable=[{...weak,evidenceCount:1},{...weak,skillId:'skill-2',skillName:'الجبر',lastEvidenceAt:'2020-01-01T00:00:00Z'}];
 await page.route('**/api/v1/parents/dashboard?**',route=>json(route,{...dashboard,children:[{...dashboard.children[0],weakSkills:questionable}]}));
 await page.goto('/parent-dashboard');await page.getByRole('button',{name:'المهارات الضعيفة'}).click();
 await expect(page.getByText(/أدلة غير كافية · 1/)).toBeVisible();await expect(page.getByText(/قياس قديم · 5/)).toBeVisible();await expect(page.getByText('42%',{exact:true})).toHaveCount(0);
 await expect(page.getByText('استكمل قياس المهارة قبل الحكم على مستواها.')).toBeVisible();
});

test('weekly report communicates evidence windows and prints report only on mobile', async ({page}) => {
  await openParentFollowup(page);
  await page.getByRole('button',{name:'تقرير الأسبوع',exact:true}).click();
  const report=page.getByRole('region',{name:'التقرير الأسبوعي للأبناء'});
  await expect(report.getByText('مهارات للمتابعة من السجل الحالي (ليست محصورة بالأسبوع)')).toBeVisible();
  await expect(report.getByRole('heading',{name:'خطوة عملية للأسبوع القادم'})).toBeVisible();
  await expect(report.getByRole('button',{name:'طباعة / حفظ PDF'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await page.emulateMedia({media:'print'});
  const sheet=page.locator('body > #parent-weekly-print');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('سارة',{exact:true})).toBeVisible();
  await expect(sheet).toContainText('الفترة:');
  await expect(sheet.locator('button')).toHaveCount(0);
  await expect(page.locator('body > :visible')).toHaveCount(1);
  await expect(report.getByRole('button',{name:'طباعة / حفظ PDF'})).toBeHidden();
  await expect(page.getByRole('navigation',{name:'أقسام لوحة ولي الأمر'})).toBeHidden();
  const pdf=await page.pdf({format:'A4',preferCSSPageSize:true});
  expect(pdf.length).toBeGreaterThan(1000);
});

test('parent browses later children without leaking the previous page and requests one weekly read per page', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({width:390,height:844});
  const reads:number[]=[];
  const child=(index:number)=>({...dashboard.children[0],studentId:'kid-'+index,name:'ابن رقم '+index});
  const rows=(n:number)=>n===1?Array.from({length:20},(_,i)=>child(i+1)):[child(21)];
  const n=(r:Route)=>Number(new URL(r.request().url()).searchParams.get('page'));
  await page.route('**/api/v1/parents/dashboard?**',r=>json(r,{
    ...dashboard,children:rows(n(r)),summary:{...dashboard.summary,totalChildren:21,visibleChildren:rows(n(r)).length},
    page:n(r),hasMore:n(r)===1,
  }));
  await page.route('**/api/v1/parents/weekly-report?**',r=>{
    reads.push(n(r));
    return json(r,{children:rows(n(r)).map(c=>({...c,assessmentCount:1,averageScore:80,studyMinutes:8})),
      periodStart:'2026-09-19',periodEnd:'2026-09-26',page:n(r),limit:20,hasMore:n(r)===1});
  });
  await page.goto('/parent-dashboard');
  const pager=page.getByRole('navigation',{name:'صفحات الأبناء'});
  await expect(pager).toBeVisible();
  await pager.getByRole('button',{name:'التالي'}).click();
  await expect(page.getByText('ابن رقم 21',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('ابن رقم 1',{exact:true})).toHaveCount(0);
  expect(reads).toEqual([]);
  await page.getByRole('button',{name:'تقرير الأسبوع',exact:true}).click();
  // On screen the visible report region carries the current page; the
  // print sheet duplicates it but stays hidden until print media applies.
  const report=page.getByRole('region',{name:'التقرير الأسبوعي للأبناء'});
  await expect(report.getByText('ابن رقم 21',{exact:true})).toBeVisible();
  await expect(report).toContainText('الصفحة الحالية فقط');
  const sheet=page.locator('body > #parent-weekly-print');
  await expect(sheet).toBeHidden();
  await page.emulateMedia({media:'print'});
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('ابن رقم 21',{exact:true})).toBeVisible();
  await expect(sheet).toContainText('الصفحة الحالية فقط');
  await page.emulateMedia({media:'screen'});
  await pager.getByRole('button',{name:'السابق'}).click();
  await expect(report).toContainText('ابن رقم 20');
  await expect(report.getByText('ابن رقم 21',{exact:true})).toHaveCount(0);
  expect(reads).toEqual([2,1]);
});

test('shrinking from 22 to 20 auto-returns to page one and keeps approvals and linking reachable', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({width:390,height:844});
  let shrunk=false;
  const child=(index:number)=>({...dashboard.children[0],studentId:'kid-'+index,name:'ابن رقم '+index});
  const pageOf=(r:Route)=>Number(new URL(r.request().url()).searchParams.get('page'));
  await page.route('**/api/v1/parents/dashboard?**',r=>{
    const n=pageOf(r);
    const rows=n===1?Array.from({length:20},(_,i)=>child(i+1)):(shrunk?[]:[child(21),child(22)]);
    return json(r,{...dashboard,children:rows,
      summary:{...dashboard.summary,totalChildren:shrunk?20:22,visibleChildren:rows.length},
      page:n,hasMore:n===1&&!shrunk});
  });
  await page.route('**/api/v1/parents/approvals',r=>json(r,{items:[{
    id:'approval-1',studentId:'kid-1',studentName:'ابن رقم 1',productId:'course-1',productName:'دورة تجريبية',
    productType:'course',finalAmountMinor:10000,currency:'SAR',status:'pending',parentApprovalStatus:'pending',
    revision:1,createdAt:'2026-09-26T10:00:00Z'}]}));
  await page.goto('/parent-dashboard');
  const pager=page.getByRole('navigation',{name:'صفحات الأبناء'});
  await pager.getByRole('button',{name:'التالي'}).click();
  await expect(page.getByText('ابن رقم 22',{exact:true}).first()).toBeVisible();
  shrunk=true;
  await page.getByRole('button',{name:'تحديث لوحة ولي الأمر'}).click();
  await expect(page.getByText('ابن رقم 20',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('ابن رقم 22',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'لا يوجد أبناء مرتبطون بالحساب'})).toHaveCount(0);
  await expect(pager).toHaveCount(0);
  await page.getByRole('button',{name:/الموافقات/}).click();
  await expect(page.getByRole('heading',{name:/الموافقات وطلبات السداد الأبوية/})).toBeVisible();
  await expect(page.getByText('دورة تجريبية',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'ربط ابن جديد',exact:true}).click();
  await expect(page.getByRole('heading',{name:'إجراءات توثيق وربط الأبناء'})).toBeVisible();
  await expect(page.getByText('الأبناء المرتبطون حالياً (20):',{exact:true})).toBeVisible();
  await expect(page.getByText(/لا يوجد أبناء مرتبطون بحسابك حاليًا/)).toHaveCount(0);
  await page.getByRole('button',{name:'متابعة الأبناء',exact:true}).click();
  await expect(page.getByText('ابن رقم 20',{exact:true}).first()).toBeVisible();
});

test('full results load only when opened and page through 45 results', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({width:390,height:844});
  const resultPages:number[]=[];
  await page.route('**/api/v1/parents/dashboard?**',r=>json(r,dashboard));
  await page.route('**/api/v1/parents/weekly-report?**',r=>json(r,{
    periodStart:'2026-09-19T12:00:00Z',periodEnd:'2026-09-26T12:00:00Z',
    children:[{studentId:'student-1',name:'سارة',avatarUrl:'',schoolIds:['school-1'],assessmentCount:2,averageScore:71.5,studyMinutes:24,weakSkills:[weak],nextAction:weak.recommendedAction}],
    page:1,limit:20,hasMore:false}));
  await page.route('**/api/v1/parents/children/student-1/results?**',r=>{
    const n=Number(new URL(r.request().url()).searchParams.get('page'));
    resultPages.push(n);
    const start=(n-1)*20;
    const count=Math.min(20,45-start);
    return json(r,{items:Array.from({length:count},(_,i)=>({...result,
      attemptId:'attempt-'+(start+i+1),attemptNumber:start+i+1,title:'نتيجة رقم '+(start+i+1)})),
      page:n,limit:20,hasMore:start+count<45});
  });
  await page.goto('/parent-dashboard');
  await expect(page.getByRole('heading',{name:'سارة',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'تقرير الأسبوع',exact:true}).click();
  await expect(page.getByRole('heading',{name:'التقرير الأسبوعي المبسط'})).toBeVisible();
  await page.getByRole('button',{name:'المهارات الضعيفة',exact:true}).click();
  await expect(page.getByText('النسبة والتناسب')).toBeVisible();
  expect(resultPages).toEqual([]);
  await page.getByRole('button',{name:'نتائج الأبناء',exact:true}).click();
  await expect(page.getByText('نتيجة رقم 1',{exact:true})).toBeVisible();
  await expect(page.getByText('نتيجة رقم 20',{exact:true})).toBeVisible();
  const pager=page.getByRole('navigation',{name:'صفحات سجل النتائج'});
  await pager.getByRole('button',{name:'التالي'}).click();
  await expect(page.getByText('نتيجة رقم 40',{exact:true})).toBeVisible();
  await pager.getByRole('button',{name:'التالي'}).click();
  await expect(page.getByText('نتيجة رقم 45',{exact:true})).toBeVisible();
  await expect(page.getByText('نتيجة رقم 40',{exact:true})).toHaveCount(0);
  await expect(pager.getByRole('button',{name:'التالي'})).toBeDisabled();
  expect(resultPages).toEqual([1,2,3]);
});

test('childless parent with a pending approval can open approvals and linking', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/v1/parents/dashboard?**', route => json(route, {
    ...dashboard, children: [], summary: { ...dashboard.summary, totalChildren: 0, visibleChildren: 0 },
  }));
  await page.route('**/api/v1/parents/approvals', route => json(route, { items: [{
    id: 'approval-pending-1', studentId: 'kid-pending', studentName: 'ابن بانتظار الربط', productId: 'course-1',
    productName: 'دورة بانتظار الموافقة', productType: 'course', finalAmountMinor: 10000, currency: 'SAR',
    status: 'pending', parentApprovalStatus: 'pending', revision: 1, createdAt: '2026-09-26T10:00:00Z' }] }));
  await page.goto('/parent-dashboard');
  await expect(page.getByRole('heading', { name: 'لا يوجد أبناء مرتبطون بالحساب' })).toBeVisible();
  await page.getByRole('button', { name: /الموافقات/ }).click();
  await expect(page.getByRole('heading', { name: /الموافقات وطلبات السداد الأبوية/ })).toBeVisible();
  await expect(page.getByText('دورة بانتظار الموافقة', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ربط ابن جديد', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'إجراءات توثيق وربط الأبناء' })).toBeVisible();
  await expect(page.getByText('الأبناء المرتبطون حالياً (0):', { exact: true })).toBeVisible();
});

test('unlinking the last of 21 children auto-returns from page two, survives a load failure, and retries', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let removed = false;
  let failOnce = true;
  const reads: number[] = [];
  const child = (n: number) => ({ ...dashboard.children[0], studentId: 'kid-' + n, name: 'ابن رقم ' + n });
  await page.route('**/api/v1/auth/csrf', r => json(r, { csrfToken: 'csrf-parent-1' }));
  await page.route('**/api/v1/parents/linked-students/kid-21', r => {
    expect(r.request().method()).toBe('DELETE');
    removed = true;
    return json(r, { message: 'تم إلغاء الربط' });
  });
  await page.route('**/api/v1/parents/dashboard?**', r => {
    const n = Number(new URL(r.request().url()).searchParams.get('page'));
    reads.push(n);
    if (removed && n === 1 && failOnce) {
      failOnce = false;
      return json(r, { message: 'تعذر التحميل' }, 503);
    }
    const children = n === 1 ? Array.from({ length: 20 }, (_, i) => child(i + 1)) : removed ? [] : [child(21)];
    return json(r, { ...dashboard, children, page: n, hasMore: n === 1 && !removed,
      summary: { ...dashboard.summary, totalChildren: removed ? 20 : 21, visibleChildren: children.length } });
  });
  await page.goto('/parent-dashboard');
  await page.getByRole('button', { name: 'ربط ابن جديد', exact: true }).click();
  const pager = page.getByRole('navigation', { name: 'صفحات الأبناء' });
  await pager.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('الأبناء المرتبطون حالياً (21):', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إلغاء الربط', exact: true }).click();
  await page.getByLabel('اسم الابن للتأكيد').fill('ابن رقم 21');
  await page.getByRole('button', { name: 'تأكيد إلغاء الربط' }).click();
  await expect(page.getByRole('heading', { name: 'تعذر تحميل بيانات الأبناء' })).toBeVisible();
  await expect(page.getByText(/لا يوجد أبناء/)).toHaveCount(0);
  await page.getByRole('button', { name: 'إعادة المحاولة' }).click();
  await expect(page.getByText('ابن رقم 20', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('ابن رقم 21', { exact: true })).toHaveCount(0);
  await expect(page.getByText('الأبناء المرتبطون حالياً (20):', { exact: true })).toBeVisible();
  await expect(pager).toHaveCount(0);
  expect(reads).toEqual([1, 2, 2, 1, 1]);
});

test('51 children keep the true counter and request one full multi-notification summary', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const child = (n: number) => ({ ...dashboard.children[0], studentId: 'kid-' + n, name: 'ابن رقم ' + n });
  const firstPage = Array.from({ length: 20 }, (_, i) => child(i + 1));
  let sends = 0;
  await page.route('**/api/v1/auth/csrf', r => json(r, { csrfToken: 'csrf-parent-1' }));
  await page.route('**/api/v1/parents/dashboard?**', r => json(r, {
    ...dashboard, children: firstPage, page: 1, hasMore: true,
    summary: { ...dashboard.summary, totalChildren: 51, visibleChildren: 20 } }));
  await page.route('**/api/v1/parents/weekly-report/send', r => {
    expect(r.request().method()).toBe('POST');
    sends++;
    return json(r, { ok: true, campaignId: 'campaign-1', recipients: 1, created: 3, studentsReported: 51,
      message: 'تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات في 3 إشعارات تشمل 51 ابنًا.' });
  });
  await page.route('**/api/v1/parents/weekly-report?**', r => json(r, {
    periodStart: '2026-09-19T12:00:00Z', periodEnd: '2026-09-26T12:00:00Z',
    children: firstPage.map(c => ({ ...c, assessmentCount: 1, averageScore: 80, studyMinutes: 8 })),
    page: 1, limit: 20, hasMore: true }));
  await page.goto('/parent-dashboard');
  await expect(page.getByText('51 طالب', { exact: true })).toBeVisible();
  await expect(page.getByText(/يرسل ملخصًا لكل الأبناء المرتبطين/)).toBeVisible();
  await page.getByRole('button', { name: 'ربط ابن جديد', exact: true }).click();
  await expect(page.getByText('الأبناء المرتبطون حالياً (51):', { exact: true })).toBeVisible();
  await expect(page.getByText('تُعرض أسماء الصفحة الحالية فقط.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'متابعة الأبناء', exact: true }).click();
  await page.getByRole('button', { name: 'طلب التقرير', exact: true }).click();
  await expect(page.getByText('تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات في 3 إشعارات تشمل 51 ابنًا.', { exact: true })).toBeVisible();
  expect(sends).toBe(1);
});

test('results page through exactly 25 results without leaking page one', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const resultPages: number[] = [];
  await page.route('**/api/v1/parents/dashboard?**', r => json(r, dashboard));
  await page.route('**/api/v1/parents/children/student-1/results?**', r => {
    const n = Number(new URL(r.request().url()).searchParams.get('page'));
    resultPages.push(n);
    const start = (n - 1) * 20;
    const count = Math.min(20, 25 - start);
    return json(r, { items: Array.from({ length: count }, (_, i) => ({ ...result,
      attemptId: 'attempt-' + (start + i + 1), attemptNumber: start + i + 1, title: 'نتيجة رقم ' + (start + i + 1) })),
      page: n, limit: 20, hasMore: start + count < 25 });
  });
  await page.goto('/parent-dashboard');
  await page.getByRole('button', { name: 'نتائج الأبناء', exact: true }).click();
  await expect(page.getByText('نتيجة رقم 20', { exact: true })).toBeVisible();
  await expect(page.getByText('نتيجة رقم 21', { exact: true })).toHaveCount(0);
  const pager = page.getByRole('navigation', { name: 'صفحات سجل النتائج' });
  await pager.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('نتيجة رقم 25', { exact: true })).toBeVisible();
  await expect(page.getByText('نتيجة رقم 20', { exact: true })).toHaveCount(0);
  await expect(pager.getByRole('button', { name: 'التالي' })).toBeDisabled();
  expect(resultPages).toEqual([1, 2]);
});

test('approvals counter is correct on first load, fetched once across child paging and tab visits', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let approvalReads = 0;
  const child = (n: number) => ({ ...dashboard.children[0], studentId: 'kid-' + n, name: 'ابن رقم ' + n });
  const approval = (n: number, status: string) => ({
    id: 'approval-' + n, studentId: 'kid-1', studentName: 'ابن رقم 1', productId: 'course-' + n,
    productName: 'دورة موافقة ' + n, productType: 'course', finalAmountMinor: 10000, currency: 'SAR',
    status, parentApprovalStatus: status, revision: 1, createdAt: '2026-09-26T10:00:00Z' });
  await page.route('**/api/v1/parents/dashboard?**', r => {
    const n = Number(new URL(r.request().url()).searchParams.get('page'));
    const children = n === 1 ? Array.from({ length: 20 }, (_, i) => child(i + 1)) : [child(21)];
    return json(r, { ...dashboard, children, page: n, hasMore: n === 1,
      summary: { ...dashboard.summary, totalChildren: 21, visibleChildren: children.length } });
  });
  await page.route('**/api/v1/parents/approvals', r => {
    approvalReads++;
    return json(r, { items: [approval(1, 'pending'), approval(2, 'pending'), approval(3, 'approved')] });
  });
  await page.goto('/parent-dashboard');
  // Counter is right before the approvals tab is ever opened; overview is not blank.
  await expect(page.getByRole('button', { name: 'الموافقات (2)', exact: true })).toBeVisible();
  await expect(page.getByText('ابن رقم 1', { exact: true }).first()).toBeVisible();
  expect(approvalReads).toBe(1);
  // Child paging must not refetch approvals or blank the page.
  const pager = page.getByRole('navigation', { name: 'صفحات الأبناء' });
  await pager.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('ابن رقم 21', { exact: true }).first()).toBeVisible();
  await pager.getByRole('button', { name: 'السابق' }).click();
  await expect(page.getByText('ابن رقم 1', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'الموافقات (2)', exact: true })).toBeVisible();
  expect(approvalReads).toBe(1);
  // Opening, leaving and reopening the tab reuses the loaded approvals.
  await page.getByRole('button', { name: 'الموافقات (2)', exact: true }).click();
  await expect(page.getByTestId('parent-approval-card')).toHaveCount(3);
  await page.getByRole('button', { name: 'متابعة الأبناء', exact: true }).click();
  await expect(page.getByText('ابن رقم 1', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'الموافقات (2)', exact: true }).click();
  await expect(page.getByTestId('parent-approval-card')).toHaveCount(3);
  expect(approvalReads).toBe(1);
});

test('approvals tab shows a loading indicator instead of a misleading zero, then the real counter', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let approvalReads = 0;
  let releaseApprovals!: () => void;
  const approvalsGate = new Promise<void>(resolve => { releaseApprovals = resolve; });
  const approval = (n: number) => ({
    id: 'approval-' + n, studentId: 'student-1', studentName: 'سارة', productId: 'course-' + n,
    productName: 'دورة موافقة ' + n, productType: 'course', finalAmountMinor: 10000, currency: 'SAR',
    status: 'pending', parentApprovalStatus: 'pending', revision: 1, createdAt: '2026-09-26T10:00:00Z' });
  await page.route('**/api/v1/parents/dashboard?**', r => json(r, dashboard));
  await page.route('**/api/v1/parents/approvals', async r => {
    approvalReads++;
    await approvalsGate;
    return json(r, { items: [approval(1), approval(2)] });
  });
  await page.goto('/parent-dashboard');
  // Dashboard is usable while approvals are still in flight, and the tab
  // must not claim there are zero pending approvals before the answer lands.
  await expect(page.getByRole('heading', { name: 'سارة', exact: true })).toBeVisible();
  const loadingTab = page.getByRole('button', { name: 'الموافقات (جاري التحميل)', exact: true });
  await expect(loadingTab).toBeVisible();
  await expect(loadingTab.locator('svg.animate-spin')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'الموافقات (0)', exact: true })).toHaveCount(0);
  expect(approvalReads).toBe(1);
  releaseApprovals();
  await expect(page.getByRole('button', { name: 'الموافقات (2)', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'الموافقات (جاري التحميل)', exact: true })).toHaveCount(0);
  expect(approvalReads).toBe(1);
});

test('approvals load failure does not blank the parent dashboard or show a misleading zero', async ({ page }) => {
  await auth(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let approvalReads = 0;
  await page.route('**/api/v1/parents/dashboard?**', r => json(r, dashboard));
  await page.route('**/api/v1/parents/approvals', r => {
    approvalReads++;
    return json(r, { message: 'تعذر تحميل طلبات الموافقات الأبوية' }, 503);
  });
  await page.goto('/parent-dashboard');
  await expect(page.getByRole('heading', { name: 'سارة', exact: true })).toBeVisible();
  const errorTab = page.getByRole('button', { name: 'الموافقات (تعذر التحميل)', exact: true });
  await expect(errorTab).toBeVisible();
  await expect(page.getByRole('button', { name: 'الموافقات (0)', exact: true })).toHaveCount(0);
  expect(approvalReads).toBe(1);
  await errorTab.click();
  await expect(page.getByRole('alert')).toContainText('تعذر تحميل طلبات الموافقات الأبوية');
  await page.getByRole('button', { name: 'متابعة الأبناء', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'سارة', exact: true })).toBeVisible();
  await expect(errorTab).toBeVisible();
  expect(approvalReads).toBe(1);
});
