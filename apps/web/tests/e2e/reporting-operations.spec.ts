import{expect,test,type Page,type Route}from'@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const student={id:'student-1',email:'student@example.com',name:'سارة',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};

function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}
async function auth(page:Page,user:typeof admin|typeof student){await page.route('**/api/v1/auth/me',route=>json(route,{user}))}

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

test('report print discloses bounded evidence and does not invent a measured zero',async({page})=>{
 await auth(page,admin);
 let empty=false;
 await page.route('**/api/v1/reports/overview**',route=>json(route,{
  scope:{kind:'platform',studentCount:600,sampledStudentCount:500,isTruncated:true,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:true},
  assessment:empty?{resultCount:0,sampledResultCount:0,resultsTruncated:false,attemptCount:0,sampledAttemptCount:0,attemptsTruncated:false,averageScore:0,passed:0,failed:0,passRate:0}:{resultCount:2500,sampledResultCount:2000,resultsTruncated:true,attemptCount:4000,sampledAttemptCount:3000,attemptsTruncated:true,averageScore:76.5,passed:1200,failed:800,passRate:60},
  weakestSkills:[],
 }));
 await page.route('**/api/v1/reports/results?**',route=>json(route,{items:empty?[]:Array.from({length:20},(_,i)=>({
  attemptId:`attempt-${i}`,studentId:`student-${i}`,studentName:`طالب ${i}`,assessmentId:'assessment-1',assessmentVersion:1,
  title:'اختبار',pathId:'path-1',subjectId:'subject-1',score:60,passed:true,correctAnswers:6,wrongAnswers:4,unanswered:0,timeSpentSeconds:420,finalizedAt:'2026-09-27T08:00:00Z',
 })),page:1,limit:20,total:empty?0:2600,hasMore:!empty}));
 await page.goto('/reports');
 await page.getByTestId('report-print-preview-btn').click();
 const preview=page.getByTestId('report-print-preview');
 const evidence=preview.getByRole('region',{name:'حدود أدلة التقرير'});
 await expect(evidence).toContainText('500 من 600');
 await expect(evidence).toContainText('2000 من 2500');
 await expect(evidence).toContainText('حد عينة المحاولات المعلن: 3000 من 4000');
 await expect(preview.getByText('النتائج الموثقة في عينة الطلاب',{exact:true})).toBeVisible();
 await expect(preview).toContainText('الصفحة الحالية تعرض 20 من 2600 نتيجة');
 await expect(preview).toContainText('توجد نتائج أخرى خارج الصفحة');
 await expect(preview).not.toContainText('غير مقاس');
 empty=true;
 await page.reload();
 await page.getByTestId('report-print-preview-btn').click();
 await expect(preview.getByText('غير مقاس',{exact:true})).toHaveCount(2);
 await expect(evidence).toContainText('لا توجد نتائج مقاسة');
 await expect(preview).toContainText('الصفحة الحالية تعرض 0 من 0 نتيجة');
 await expect(preview.getByText('0%',{exact:true})).toHaveCount(0);
});

test('aggregate-only report avoids detail reads and prints the allowed overview',async({page})=>{
 await auth(page,admin);
 let requests=0;
 await page.route('**/api/v1/reports/overview**',route=>json(route,{
  scope:{kind:'platform',studentCount:10,sampledStudentCount:10,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:false,canExport:false},
  assessment:{resultCount:5,sampledResultCount:5,resultsTruncated:false,attemptCount:5,sampledAttemptCount:5,attemptsTruncated:false,averageScore:75,passed:4,failed:1,passRate:80},
  weakestSkills:[],
 }));
 await page.route('**/api/v1/reports/results?**',route=>{requests++;return json(route,{message:'Forbidden'},403)});
 await page.goto('/reports');
 await expect(page.getByText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.',{exact:true})).toBeVisible();
 expect(requests).toBe(0);
 await expect(page.getByText('لا توجد نتائج في النطاق الحالي.',{exact:true})).toHaveCount(0);
 await page.getByTestId('report-print-preview-btn').click();
 const preview=page.getByTestId('report-print-preview');
 await expect(preview).toContainText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.');
 await expect(preview).not.toContainText('لا توجد نتائج في النطاق الحالي.');
 await expect(preview).not.toContainText('الصفحة الحالية تعرض');
 expect(requests).toBe(0);
});

test('allowed detail failure preserves valid overview and does not invent empty details',async({page})=>{
 await auth(page,admin);
 let fail=true;
 await page.route('**/api/v1/reports/overview**',route=>json(route,{
  scope:{kind:'platform',studentCount:10,sampledStudentCount:10,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:true},
  assessment:{resultCount:5,sampledResultCount:5,resultsTruncated:false,attemptCount:5,sampledAttemptCount:5,attemptsTruncated:false,averageScore:75,passed:4,failed:1,passRate:80},
  weakestSkills:[],
 }));
 await page.route('**/api/v1/reports/results?**',route=>fail?json(route,{message:'internal backend detail'},500):json(route,{items:[],page:1,limit:20,total:0,hasMore:false}));
 await page.goto('/reports');
 await expect(page.getByText('تعذر تحميل تفاصيل النتائج. استخدم تحديث لإعادة المحاولة.',{exact:true})).toBeVisible();
 await expect(page.getByText('internal backend detail')).toHaveCount(0);
 await expect(page.getByText('لا توجد نتائج في النطاق الحالي.',{exact:true})).toHaveCount(0);
 await page.getByTestId('report-print-preview-btn').click();
 const preview=page.getByTestId('report-print-preview');
 await expect(preview).toContainText('تعذر تحميل تفاصيل النتائج.');
 await expect(preview).not.toContainText('لا توجد نتائج في النطاق الحالي.');
 await expect(preview).not.toContainText('الصفحة الحالية تعرض');
 fail=false;
 await page.reload();
 await expect(page.getByText('لا توجد نتائج في النطاق الحالي.',{exact:true})).toBeVisible();
});

test('director scope change aborts old detail read and preserves new aggregate scope',async({page})=>{
 const director={...admin,id:'director-1',role:'school_admin',roles:['school_admin']};
 await auth(page,director);
 const permissions=['SCHOOL_REPORTS_AGGREGATE_VIEW'];
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[
  {schoolId:'school-1',schoolName:'مدرسة أولى',role:'school_admin',permissions:[...permissions,'SCHOOL_REPORTS_DETAILED_VIEW'],modules:['SCHOOL_CORE'],source:'membership'},
  {schoolId:'school-2',schoolName:'مدرسة ثانية',role:'school_admin',permissions,modules:['SCHOOL_CORE'],source:'membership'},
 ]}));
 await page.route('**/api/v1/schools/*/classes*',route=>json(route,{classes:[],pagination:{page:1,limit:100,total:0,totalPages:1}}));
 const requestedSchools:string[]=[];
 await page.route('**/api/v1/reports/overview**',route=>{
  const schoolId=new URL(route.request().url()).searchParams.get('schoolId');
  return json(route,{
   scope:{kind:'school',schoolId,studentCount:10,sampledStudentCount:10,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:schoolId==='school-1',canExport:false},
   assessment:{resultCount:5,sampledResultCount:5,resultsTruncated:false,attemptCount:5,sampledAttemptCount:5,attemptsTruncated:false,averageScore:75,passed:4,failed:1,passRate:80},
   weakestSkills:[],
  });
 });
 let releaseDetail!:()=>void;
 const detailBlocked=new Promise<void>(resolve=>{releaseDetail=resolve});
 await page.route('**/api/v1/reports/results?**',async route=>{
  const schoolId=new URL(route.request().url()).searchParams.get('schoolId')||'';
  requestedSchools.push(schoolId);
  if(schoolId==='school-1'){
   await detailBlocked;
   await json(route,{items:[{attemptId:'old-attempt',title:'نتيجة قديمة من النطاق الأول',studentName:'طالب أول',score:50,correctAnswers:1,wrongAnswers:1,unanswered:0,finalizedAt:'2026-09-27T08:00:00Z'}],page:1,limit:20,total:1,hasMore:false}).catch(()=>{});
  }else await json(route,{message:'Forbidden'},403);
 });
 try{
  await page.goto('/reports');
  await expect(page.getByText('جاري تحميل تفاصيل النتائج...', {exact:true})).toBeVisible();
  await expect.poll(()=>requestedSchools).toEqual(['school-1']);
  await page.getByLabel('مدرسة التقرير').selectOption('school-2');
  await expect(page.getByText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.',{exact:true})).toBeVisible();
  releaseDetail();
  await page.getByTestId('report-print-preview-btn').click();
  await expect(page.getByTestId('report-print-preview')).toContainText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.');
  await expect(page.getByText('نتيجة قديمة من النطاق الأول')).toHaveCount(0);
  expect(requestedSchools).toEqual(['school-1']);
 }finally{releaseDetail()}
});
