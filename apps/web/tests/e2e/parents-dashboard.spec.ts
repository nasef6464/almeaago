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
 await expect(page.getByText('التقرير الأسبوعي المبسط')).toBeVisible();
 await expect(page.getByText(/يُحسب المتوسط من اختبارات آخر 7 أيام فقط/)).toBeVisible();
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
  await expect(report.getByText('سارة',{exact:true})).toBeVisible();
  await expect(report.getByRole('button',{name:'طباعة / حفظ PDF'})).toBeHidden();
  await expect(page.getByRole('navigation',{name:'أقسام لوحة ولي الأمر'})).toBeHidden();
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
  const report=page.locator('#parent-weekly-print');
  await expect(report.getByText('ابن رقم 21',{exact:true})).toBeVisible();
  await expect(report).toContainText('الصفحة الحالية فقط');
  await pager.getByRole('button',{name:'السابق'}).click();
  await expect(report).toContainText('ابن رقم 20');
  await expect(report.getByText('ابن رقم 21',{exact:true})).toHaveCount(0);
  expect(reads).toEqual([2,1]);
});
