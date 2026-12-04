import{expect,test,type Page,type Route}from'@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const student={id:'student-1',email:'student@example.com',name:'سارة',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};

function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}
async function auth(page:Page,user:typeof admin|typeof student){await page.route('**/api/v1/auth/me',route=>json(route,{user}))}

test('admin school measurement distinguishes current counts and withheld groups', async ({page}, testInfo) => {
  test.setTimeout(90_000);
  await auth(page, admin);
  let withheld = false;
  await page.route('**/api/v1/reports/published-goal-supply?**', route => json(route, {}, 404));
  let oldServer = false;
  await page.route('**/api/v1/reports/school-measurement', route => {
    expect(new URL(route.request().url()).search).toBe('');
    if (oldServer) return json(route, {}, 404);
    return json(route, withheld ? {status: 'withheld'} : {
      status: 'available', asOf: '2026-12-04T09:00:00Z',
      counts: {targeted: 18, measured: 12, notMeasured: 6},
    });
  });
  await page.route('**/api/v1/reports/overview**', route => json(route, {
    scope: {kind: 'platform', studentCount: 90, canExport: false},
    assessment: {resultCount: 30, averageScore: 72, passRate: 81}, weakestSkills: [],
  }));
  await page.route('**/api/v1/reports/results?**', route =>
    json(route, {items: [], page: 1, limit: 20, total: 0, hasMore: false}));
  await page.goto('/admin-dashboard/reports', {waitUntil: 'domcontentloaded'});
  const panel = page.getByRole('region', {name: 'تغطية القياس المدرسي'});
  await expect(panel.getByText('الطلاب المستهدفون')).toBeVisible();
  for (const value of [18, 12, 6]) {
    await expect(panel.getByText(new Intl.NumberFormat('ar-SA').format(value), {exact: true})).toBeVisible();
  }
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({width, height});
    await panel.screenshot({path: testInfo.outputPath(`school-measurement-${width}.png`)});
  }
  withheld = true;
  await page.getByRole('button', {name: 'تحديث', exact: true}).click();
  await expect(panel.getByRole('status')).toHaveText('حُجبت الأعداد لحماية خصوصية المجموعات الصغيرة.');
  await expect(panel.getByText('الطلاب المستهدفون')).toHaveCount(0);
  await expect(panel.locator('time')).toHaveCount(0);
  oldServer = true;
  const request = page.waitForResponse(response => response.url().endsWith('/school-measurement') && response.status() === 404);
  await page.getByRole('button', {name: 'تحديث', exact: true}).click();
  await request;
  await expect(panel).toHaveCount(0);
});

test('student report is self-scoped, bounded and exposes no answer-level data',async({page})=>{
 await auth(page,student);
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}]}));
 let lastOverviewUrl='';
 await page.route('**/api/v1/reports/overview**',route=>{lastOverviewUrl=route.request().url();return json(route,{
  scope:{kind:'student',studentCount:1,sampledStudentCount:1,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:true},
  assessment:{resultCount:3,sampledResultCount:3,resultsTruncated:false,attemptCount:3,sampledAttemptCount:3,attemptsTruncated:false,averageScore:76.5,passed:2,failed:1,passRate:66.667},
  weakestSkills:[{skillId:'skill-1',skillName:'النسبة والتناسب',evidenceCount:5,affectedStudents:1,mastery:40}],
 })});
 let lastExportUrl='';
 await page.route('**/api/v1/reports/results.csv**',route=>{lastExportUrl=route.request().url();return route.fulfill({status:200,contentType:'text/csv',body:'attempt_id,score\nattempt-1,78\n'})});
 await page.route('**/api/v1/reports/results?**',route=>json(route,{items:[{
  attemptId:'attempt-1',studentId:'student-1',studentName:'سارة',assessmentId:'assessment-1',assessmentVersion:2,
  title:'اختبار الكمي',pathId:'path-1',subjectId:'subject-1',score:78,passed:true,correctAnswers:8,wrongAnswers:2,
  unanswered:0,timeSpentSeconds:420,finalizedAt:'2026-09-27T08:00:00Z',
 }],page:1,limit:20,total:1,hasMore:false}));

 await page.goto('/reports');
 await expect(page.getByRole('heading',{name:'تقارير الأداء'})).toBeVisible();
 await page.getByLabel('مسار التقرير').selectOption('path-1');
 await page.getByLabel('مادة التقرير').selectOption('subject-1');
 await expect.poll(()=>lastOverviewUrl).toContain('pathId=path-1');
 await expect.poll(()=>lastOverviewUrl).toContain('subjectId=subject-1');
 await expect(page.getByText('النسبة والتناسب',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('اختبار الكمي')).toBeVisible();
 await expect(page.getByText('78%',{exact:true}).first()).toBeVisible();
 await expect(page.locator('body')).not.toContainText('correctOptionIndex');
 await expect(page.locator('body')).not.toContainText('answerKey');
 await expect(page.getByText('مفتاح الإجابة',{exact:true})).toHaveCount(0);
 await page.getByText('فترة مخصصة',{exact:true}).click();
 await page.getByLabel('بداية فترة التقرير').fill('2026-09-01');
 await page.getByLabel('نهاية فترة التقرير').fill('2026-09-28');
 await expect.poll(()=>lastOverviewUrl).toContain('dateFrom=2026-09-01');
 await expect.poll(()=>lastOverviewUrl).toContain('dateTo=2026-09-28');
 await expect(page.getByText(/الفترة المطبقة/)).toBeVisible();
 await page.getByRole('button',{name:'CSV'}).click();
 await expect.poll(()=>lastExportUrl).toContain('dateFrom=2026-09-01');
 await expect.poll(()=>lastExportUrl).toContain('dateTo=2026-09-28');
 await page.screenshot({path:'test-results/reporting-student-mobile.png',fullPage:true});
 await page.setViewportSize({width:820,height:1180});
 await expect(page.getByRole('heading',{name:'تقارير الأداء'})).toBeVisible();
 await expect(page.getByText('المهارات التي تبدأ بها')).toBeVisible();
 await page.screenshot({path:'test-results/reporting-student-tablet.png',fullPage:true});
});

test('admin operations center exposes evidence gaps instead of claiming release proof',async({page})=>{
 await auth(page,admin);
 await page.route('**/api/v1/operations/readiness',route=>json(route,{
  checkedAt:'2026-09-27T08:30:00Z',status:'ready_with_notes',
  dependencies:{postgres:true,redis:true},
  integrations:[
   {id:'r2',configured:true,required:false,detail:'Cloudflare R2 media storage'},
   {id:'tap',configured:false,required:false,detail:'Tap payment provider'},
  ],
  counts:{notificationPending:2,notificationRetrying:1,notificationFailed:0,auditBlocked24h:1,auditFailed24h:0,liveClassrooms:2,enabledAiProviders:1},
  releaseIdentity:{environment:'staging',commitSha:'abc123def456',deploymentProvider:'render',proof:'declared',detail:'Runtime declares an exact release SHA; external deployment verification is still required before certification.'},
  releaseEvidence:[
   {id:'release_identity',status:'declared',detail:'Runtime declares an exact release SHA; external deployment verification is still required before certification.'},
   {id:'observability',status:'configured_not_verified',detail:'Observability export is configured, but live event/trace ingestion and alert routing still require external verification.'},
   {id:'backup_restore',status:'external_proof_required',detail:'A dated isolated restore drill with measured RPO/RTO is not recorded by the application.'},
   {id:'performance_load',status:'external_proof_required',detail:'Production-equivalent performance evidence is external.'},
   {id:'governance',status:'external_proof_required',detail:'Repository protection requires external evidence.'},
  ],
  releaseDecision:'internal_ready_external_evidence_pending',
  backupRestoreProof:'external_proof_required',
  backupRestoreDetail:'The application records no verified backup/restore drill yet; deployment infrastructure must supply dated restore evidence.',
 }));
 await page.route('**/api/v1/operations/audit?**',route=>json(route,{
  items:[{id:'audit-1',actorUserId:'admin-1',actorName:'مدير المنصة',action:'commerce.payment.reversal',resourceType:'payment_request',resourceId:'pay-1',status:'success',metadata:{source:'provider_webhook'},createdAt:'2026-09-27T08:00:00Z'}],
  page:1,limit:50,total:1,hasMore:false,blockedCount24h:1,failedCount24h:0,
 }));

 await page.goto('/admin-dashboard/operations');
 await expect(page.getByRole('heading',{name:'مركز العمليات والتدقيق'})).toBeVisible();
 await expect(page.getByText('جاهزية مع ملاحظات خارجية')).toBeVisible();
 await expect(page.getByTestId('backup-restore-proof')).toHaveText('external_proof_required');
 await expect(page.getByText(/no verified backup\/restore drill yet/)).toBeVisible();
 await expect(page.getByText('Tap payment provider')).toBeVisible();
 await expect(page.getByText('غير مثبت',{exact:true})).toBeVisible();
 await expect(page.getByText('commerce.payment.reversal')).toBeVisible();
 await expect(page.getByTestId('release-evidence')).toContainText('abc123def456');
 await expect(page.getByTestId('release-evidence')).toContainText('configured_not_verified');
 await expect(page.getByTestId('release-evidence')).toContainText('internal_ready_external_evidence_pending');
 await expect(page.getByText(/الإجمالي 1/)).toBeVisible();
 await page.screenshot({path:'test-results/operations-admin.png',fullPage:true});
});

test('admin sees reviewed item families per published goal skill and can page or recover', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await auth(page, admin);
  await page.route('**/api/v1/reports/overview**', route => json(route, {
    scope: {kind:'platform',studentCount:0,canExport:false},
    assessment: {resultCount:0,averageScore:0,passRate:0}, weakestSkills: [],
  }));
  await page.route('**/api/v1/reports/results?**', route => json(route, {items:[],page:1,limit:20,total:0,hasMore:false}));
  await page.route('**/api/v1/reports/school-measurement', route => json(route, {status:'disabled'}));
  const row = {goalId:'75000000-0000-0000-0000-000000000007',version:'v2',pathName:'القدرات',
    subjectName:'الهندسة الكمية',skillId:'75000000-0000-0000-0000-000000000005',skillName:'مساحة المثلث',
    reviewedFamilies:1,minimumReviewedFamilies:2,content:{status:'visible',hasFoundation:false,hasTraining:false}};
  let failSecondPage = true;
  let legacyServer = false;
  await page.route('**/api/v1/reports/published-goal-supply?**', route => {
    if (legacyServer) return json(route, {}, 404);
    const requestedPage = new URL(route.request().url()).searchParams.get('page');
    if (requestedPage === '1') return json(route, {items:[row],hasMore:true});
    expect(requestedPage).toBe('2');
    if (failSecondPage) return json(route, {message:'Unavailable'}, 503);
    return json(route, {items:[{...row, skillName:'المثلثات الخاصة',reviewedFamilies:0,minimumReviewedFamilies:null,content:{status:'hidden'}}],hasMore:false});
  });
  await page.goto('/admin-dashboard/reports', {waitUntil:'domcontentloaded'});
  const panel = page.getByRole('region', {name:'مخزون القياس للأهداف المنشورة'});
  await expect(panel.getByText('مساحة المثلث')).toBeVisible();
  await expect(panel.getByRole('listitem').filter({hasText:'مساحة المثلث'})).toContainText('الحد الأدنى في السياسة');
  await expect(panel.getByRole('link', {name:'ينقصها تأسيس ظاهر'})).toHaveAttribute('href','/admin-dashboard/content?tab=foundation');
  await expect(panel.getByRole('link', {name:'ينقصها تدريب ظاهر يتضمن المهارة'})).toHaveAttribute('href','/admin-dashboard/assessments');
  await panel.getByRole('button', {name:'التالي'}).click();
  await expect(panel.getByText('تعذر تحميل مخزون القياس.')).toBeVisible();
  await expect(panel.getByRole('button', {name:'السابق'})).toBeEnabled();
  failSecondPage = false;
  await panel.getByRole('button', {name:'إعادة المحاولة'}).click();
  await expect(panel.getByText('المثلثات الخاصة')).toBeVisible();
  await expect(panel.getByText('لا تشترط سياسة الإصدار العائلات المراجَعة')).toBeVisible();
  await expect(panel.getByText('المسار أو المادة مخفيان في ساحة التعلم.')).toBeVisible();
  await expect(panel.getByRole('link', {name:'ينقصها تأسيس ظاهر'})).toHaveCount(0);
  await expect(panel.getByRole('button', {name:'التالي'})).toBeDisabled();
  await panel.getByRole('button', {name:'السابق'}).click();
  await expect(panel.getByText('مساحة المثلث')).toBeVisible();
  legacyServer = true;
  const replacement = page.waitForResponse(response => response.url().includes('/published-goal-supply') && response.status() === 404);
  await page.getByRole('button', {name:'تحديث',exact:true}).click();
  await replacement;
  await expect(panel).toHaveCount(0);
});

test('independent goal preview shows only its fixed window and withholds both cells', async ({page}) => {
  await auth(page,admin);
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/v1/reports/overview**', route => json(route, {
    scope:{kind:'platform',studentCount:0,canExport:false},
    assessment:{resultCount:0,averageScore:0,passRate:0},weakestSkills:[],
  }));
  await page.route('**/api/v1/reports/results?**', route => json(route,{items:[],page:1,limit:20,total:0,hasMore:false}));
  await page.route('**/api/v1/reports/school-measurement',route=>json(route,{status:'disabled'}));
  await page.route('**/api/v1/reports/published-goal-supply?**',route=>json(route,{},404));
  let withheld = false;
  await page.route('**/api/v1/reports/independent-goal-measurement', route => {
    expect(new URL(route.request().url()).search).toBe('');
    return json(route, withheld ? {status:'withheld'} : {status:'available',
      window:{goalId:'77000000-0000-4000-8000-000000000090',version:'v1',pathName:'القدرات',from:'2026-11-01T00:00:00Z',until:'2026-11-29T00:00:00Z'},
      counts:{participants:7,measured:2,notMeasured:5}});
  });
  await page.goto('/admin-dashboard/reports',{waitUntil:'domcontentloaded'});
  const panel = page.getByRole('region',{name:'تغطية قياس المشاركين في هدف التعلم المستقل'});
  await expect(panel.getByText('المشاركون',{exact:true})).toBeVisible();
  await expect(panel.getByText('القدرات',{exact:false})).toBeVisible();
  await expect(panel.locator('time')).toHaveCount(2);
  for (const count of [7,2,5]) {
    await expect(panel.getByText(new Intl.NumberFormat('ar-SA').format(count),{exact:true})).toBeVisible();
  }
  withheld = true;
  await page.getByRole('button',{name:'تحديث',exact:true}).click();
  await expect(panel.getByRole('status')).toContainText('الأعداد محجوبة');
  await expect(panel.getByText('المشاركون',{exact:true})).toHaveCount(0);
  await expect(panel.locator('time')).toHaveCount(0);
});
