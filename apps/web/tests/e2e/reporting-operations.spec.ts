import{expect,test,type Page,type Route}from'@playwright/test';
import{readFile}from'node:fs/promises';

// Read the generated PDF back with the project's own pdfjs-dist. Arabic glyphs
// extract as presentation forms, so content proof uses unique Latin/digit
// markers plus DOM assertions for the Arabic copy.
async function pdfProof(buffer:Buffer){
 const pdfjs=await import('pdfjs-dist/legacy/build/pdf.mjs');
 const doc=await pdfjs.getDocument({data:new Uint8Array(buffer)}).promise;
 let text='';let width=0;let height=0;
 for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);const viewport=page.getViewport({scale:1});width=viewport.width;height=viewport.height;const content=await page.getTextContent();text+=content.items.map((item:any)=>item.str).join(' ')+' ';}
 return{pages:doc.numPages,width,height,compact:text.replace(/\s+/g,'')};
}
const longMarker='LONGPRIVATEMARKER'+'X'.repeat(90);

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
 let lastXlsxUrl='';
 await page.route('**/api/v1/reports/results.xlsx**',route=>{lastXlsxUrl=route.request().url();return route.fulfill({status:200,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:'PK test workbook'})});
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
 await expect(page.getByText('اختبار الكمي').first()).toBeVisible();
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
 const csvDownload=page.waitForEvent('download');
 await page.getByRole('button',{name:'CSV'}).click();
 expect((await csvDownload).suggestedFilename()).toBe('assessment-results.csv');
 await expect.poll(()=>lastExportUrl).toContain('dateFrom=2026-09-01');
 await expect.poll(()=>lastExportUrl).toContain('dateTo=2026-09-28');
 const download=page.waitForEvent('download');
 await page.getByRole('button',{name:'Excel (XLSX)'}).click();
 expect((await download).suggestedFilename()).toBe('assessment-results.xlsx');
 await expect.poll(()=>lastXlsxUrl).toContain('dateFrom=2026-09-01');
 await expect.poll(()=>lastXlsxUrl).toContain('dateTo=2026-09-28');
 expect(new URL(lastXlsxUrl).searchParams.get('pathId')).toBe('path-1');
 // A long export is cancelled on a scope/filter change. Returning to the
 // original scope must not leave a stale busy flag or cause a late download.
 let releaseXlsx!:()=>void;
 const delayed=new Promise<void>(resolve=>{releaseXlsx=resolve});
 let laterDownloads=0;
 page.on('download',()=>{laterDownloads++});
 await page.route('**/api/v1/reports/results.xlsx**',async route=>{await delayed;await route.fulfill({status:200,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:'PK delayed'}).catch(()=>{});});
 const startedExport=page.waitForRequest(r=>r.url().includes('/results.xlsx'));
 await page.getByRole('button',{name:'Excel (XLSX)'}).click();await startedExport;
 await expect(page.getByRole('button',{name:'Excel (XLSX)'})).toBeDisabled();
 await page.getByLabel('بداية فترة التقرير').fill('2026-09-02');
 await expect.poll(()=>lastOverviewUrl).toContain('dateFrom=2026-09-02');
 await page.getByLabel('بداية فترة التقرير').fill('2026-09-01');
 await expect.poll(()=>lastOverviewUrl).toContain('dateFrom=2026-09-01');
 releaseXlsx();
 await expect(page.getByRole('button',{name:'Excel (XLSX)'})).toBeEnabled();
 await expect(page.getByRole('button',{name:'CSV'})).toBeEnabled();
 expect(laterDownloads).toBe(0);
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
 const longTitle = 'اختبار ' + 'W'.repeat(96) + 'END';
 let empty=false;
 await page.route('**/api/v1/reports/overview**',route=>json(route,{
  scope:{kind:'platform',studentCount:600,sampledStudentCount:500,isTruncated:true,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:true},
  assessment:empty?{resultCount:0,sampledResultCount:0,resultsTruncated:false,attemptCount:0,sampledAttemptCount:0,attemptsTruncated:false,averageScore:0,passed:0,failed:0,passRate:0}:{resultCount:2500,sampledResultCount:2000,resultsTruncated:true,attemptCount:4000,sampledAttemptCount:3000,attemptsTruncated:true,averageScore:76.5,passed:1200,failed:800,passRate:60},
  weakestSkills:[],
 }));
 await page.route('**/api/v1/reports/results?**',route=>json(route,{items:empty?[]:Array.from({length:20},(_,i)=>({
  attemptId:`attempt-${i}`,studentId:`student-${i}`,studentName:`طالب ${i}`,assessmentId:'assessment-1',assessmentVersion:1,
  title:i===0?longTitle:'اختبار',pathId:'path-1',subjectId:'subject-1',score:60,passed:true,correctAnswers:6,wrongAnswers:4,unanswered:0,timeSpentSeconds:420,finalizedAt:'2026-09-27T08:00:00Z',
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
 await page.locator('html').evaluate(el=>el.classList.add('dark'));
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:900});
  await expect(preview).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await expect(preview).toContainText('بدون حد بداية — بدون حد نهاية');
 await expect(preview).toContainText('وقت إعداد المعاينة (وقت الجهاز، الرياض)');
 await page.emulateMedia({media:'print'});
 const paper=page.locator('#professional-report-print');
 await expect(paper).toBeVisible();
 await expect(paper).toHaveCSS('overflow-wrap','anywhere');
 await expect(paper.locator('button,input,select,textarea')).toHaveCount(0);
 await expect(page.locator('body > :visible')).toHaveCount(1);
 await expect(preview).toBeHidden();
 await expect(page.locator('h1').filter({hasText:'التقارير والتحليلات'})).toHaveCount(1);
 await expect(page.locator('h1').filter({hasText:'التقارير والتحليلات'})).toBeHidden();
 await expect(preview.getByRole('button',{name:'طباعة / حفظ PDF'})).toBeHidden();
 expect(await paper.locator('h2').evaluate(el=>getComputedStyle(el).color)).toBe('rgb(17, 17, 17)');
 expect(await paper.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
 await expect(paper).toContainText(longTitle);
 for (const width of [390,1440]) {
  await page.setViewportSize({width,height:900});
  await page.evaluate(()=>document.fonts.ready);
  expect(await paper.locator('td,th').evaluateAll(cells=>cells.every(cell=>cell.scrollWidth<=cell.clientWidth+1))).toBe(true);
  await page.pdf({path:test.info().outputPath(width===390?'professional-mobile.pdf':'professional-report-only.pdf'),printBackground:true,preferCSSPageSize:true});
 }
 await page.emulateMedia({media:'screen'});
 await page.keyboard.press('Escape');
 await expect(preview).toHaveCount(0);
 await expect(page.getByTestId('report-print-preview-btn')).toBeFocused();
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
 await expect(page.getByText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.',{exact:true}).first()).toBeVisible();
 await expect(page.getByRole('button',{name:'Excel (XLSX)'})).toHaveCount(0);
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
 await expect(page.getByText('تعذر تحميل تفاصيل النتائج. استخدم تحديث لإعادة المحاولة.',{exact:true}).first()).toBeVisible();
 await expect(page.getByText('internal backend detail')).toHaveCount(0);
 await expect(page.getByText('لا توجد نتائج في النطاق الحالي.',{exact:true})).toHaveCount(0);
 await page.getByTestId('report-print-preview-btn').click();
 const preview=page.getByTestId('report-print-preview');
 await expect(preview).toContainText('تعذر تحميل تفاصيل النتائج.');
 await expect(preview).not.toContainText('لا توجد نتائج في النطاق الحالي.');
 await expect(preview).not.toContainText('الصفحة الحالية تعرض');
 fail=false;
 await page.reload();
 await expect(page.getByText('لا توجد نتائج في النطاق الحالي.',{exact:true}).first()).toBeVisible();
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
  await expect(page.getByText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.',{exact:true}).first()).toBeVisible();
  releaseDetail();
  await page.getByTestId('report-print-preview-btn').click();
  await expect(page.getByTestId('report-print-preview')).toContainText('تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.');
  await expect(page.getByText('نتيجة قديمة من النطاق الأول')).toHaveCount(0);
  expect(requestedSchools).toEqual(['school-1']);
 }finally{releaseDetail()}
});

for(const role of ['teacher','supervisor','school_admin']){
 test(`${role} without export permission sees authorized details on screen but prints aggregates only`,async({page})=>{
  await auth(page,{...admin,id:`${role}-1`,role,roles:[role]});
  await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[
   {schoolId:'school-1',schoolName:'مدرسة اختبار',role,permissions:['SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_REPORTS_DETAILED_VIEW'],modules:['SCHOOL_CORE'],source:'membership'},
  ]}));
  await page.route('**/api/v1/schools/*/classes*',route=>json(route,{classes:[],pagination:{page:1,limit:100,total:0,totalPages:1}}));
  await page.route('**/api/v1/reports/overview**',route=>json(route,{
   scope:{kind:role==='school_admin'?'school':role,schoolId:'school-1',studentCount:10,sampledStudentCount:10,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:false},
   assessment:{resultCount:5,sampledResultCount:5,resultsTruncated:false,attemptCount:5,sampledAttemptCount:5,attemptsTruncated:false,averageScore:75,passed:4,failed:1,passRate:80},
   weakestSkills:[],
  }));
  await page.route('**/api/v1/reports/results?**',route=>json(route,{
   items:[{attemptId:'private-attempt',title:'تقييم فردي سري '+longMarker,studentName:'طالب اختبار سري '+longMarker,score:47,correctAnswers:1,wrongAnswers:1,unanswered:0,finalizedAt:'2026-09-27T08:00:00Z'}],
   page:1,limit:20,total:1,hasMore:false,
  }));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/reports');
  await expect(page.getByText('طالب اختبار سري',{exact:false})).toBeVisible();
  await expect(page.getByRole('button',{name:'Excel (XLSX)'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'CSV',exact:true})).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  // Browser print shortcut, outside of the preview.
  await page.emulateMedia({media:'print'});
  await expect(page.getByText('طالب اختبار سري',{exact:false})).toBeHidden();
  await expect(page.getByText('47%',{exact:true})).toBeHidden();
  await page.emulateMedia({media:'screen'});
  await page.getByTestId('report-print-preview-btn').click();
  await expect(page.getByTestId('report-print-preview')).not.toContainText('طالب اختبار سري');
  await page.emulateMedia({media:'print'});
  const paper=page.locator('#professional-report-print');
  await expect(paper).toBeVisible();
  await expect(paper).toContainText('75%');
  await expect(paper).toContainText('80%');
  await expect(paper).not.toContainText('طالب اختبار سري');
  await expect(paper).not.toContainText('47%');
  await expect(paper).not.toContainText('تقييم فردي سري');
  await expect(paper).not.toContainText(longMarker);
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:test.info().outputPath('aggregate-only-print-390.png')});
  const pdf=await page.pdf({path:test.info().outputPath('aggregate-only.pdf'),format:'A4',preferCSSPageSize:true});
  const proof=await pdfProof(pdf);
  expect(proof.pages).toBeGreaterThanOrEqual(1);
  expect(Math.round(proof.width)).toBe(595);expect(Math.round(proof.height)).toBe(842);
  expect(proof.compact).toContain('75%');expect(proof.compact).toContain('80%');
  expect(proof.compact).not.toContain('47%');expect(proof.compact).not.toContain('LONGPRIVATEMARKER');
 });
}

test('detail plus export permission exports CSV/XLSX and prints individual rows with long text',async({page})=>{
 await auth(page,{...admin,id:'director-export-1',role:'school_admin',roles:['school_admin']});
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[
  {schoolId:'school-1',schoolName:'مدرسة اختبار',role:'school_admin',permissions:['SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_REPORTS_DETAILED_VIEW','SCHOOL_REPORTS_EXPORT'],modules:['SCHOOL_CORE'],source:'membership'},
 ]}));
 await page.route('**/api/v1/schools/*/classes*',route=>json(route,{classes:[],pagination:{page:1,limit:100,total:0,totalPages:1}}));
 await page.route('**/api/v1/reports/overview**',route=>json(route,{
  scope:{kind:'school',schoolId:'school-1',studentCount:10,sampledStudentCount:10,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:true,canExport:true},
  assessment:{resultCount:5,sampledResultCount:5,resultsTruncated:false,attemptCount:5,sampledAttemptCount:5,attemptsTruncated:false,averageScore:75,passed:4,failed:1,passRate:80},
  weakestSkills:[],
 }));
 await page.route('**/api/v1/reports/results?**',route=>json(route,{
  items:[{attemptId:'allowed-attempt',title:'تقييم مسموح '+longMarker,studentName:'طالب مسموح '+longMarker,score:47,correctAnswers:1,wrongAnswers:1,unanswered:0,finalizedAt:'2026-09-27T08:00:00Z'}],
  page:1,limit:20,total:1,hasMore:false,
 }));
 await page.route('**/api/v1/reports/results.csv**',route=>route.fulfill({status:200,contentType:'text/csv',body:'student_name,score\n'+longMarker+',47\n'}));
 await page.route('**/api/v1/reports/results.xlsx**',route=>route.fulfill({status:200,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',body:'PK test workbook'}));
 await page.goto('/reports');
 await expect(page.getByText('طالب مسموح',{exact:false}).first()).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 const csvDownload=page.waitForEvent('download');
 await page.getByRole('button',{name:'CSV',exact:true}).click();
 const csv=await csvDownload;
 expect(csv.suggestedFilename()).toBe('school-assessment-results.csv');
 expect(await readFile(await csv.path(),'utf8')).toContain(longMarker);
 const xlsxDownload=page.waitForEvent('download');
 await page.getByRole('button',{name:'Excel (XLSX)'}).click();
 expect((await xlsxDownload).suggestedFilename()).toBe('school-assessment-results.xlsx');
 await page.getByTestId('report-print-preview-btn').click();
 await expect(page.getByTestId('report-print-preview')).toContainText(longMarker);
 await page.emulateMedia({media:'print'});
 const paper=page.locator('#professional-report-print');
 await expect(paper).toBeVisible();
 await expect(paper).toContainText(longMarker);
 await expect(paper).toContainText('47%');
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:test.info().outputPath('individual-print-390.png')});
 const proof=await pdfProof(await page.pdf({path:test.info().outputPath('individual-allowed.pdf'),format:'A4',preferCSSPageSize:true}));
 expect(Math.round(proof.width)).toBe(595);expect(Math.round(proof.height)).toBe(842);
 expect(proof.compact).toContain('LONGPRIVATEMARKER');
 expect(proof.compact).toContain('47%');
 await page.emulateMedia({media:'screen'});
 await page.setViewportSize({width:1440,height:900});
 await expect(page.getByTestId('report-print-preview')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('export permission without detail permission grants no individual export or print',async({page})=>{
 await auth(page,{...admin,id:'director-export-only-1',role:'school_admin',roles:['school_admin']});
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/schools/context',route=>json(route,{contexts:[
  {schoolId:'school-1',schoolName:'مدرسة اختبار',role:'school_admin',permissions:['SCHOOL_REPORTS_AGGREGATE_VIEW','SCHOOL_REPORTS_EXPORT'],modules:['SCHOOL_CORE'],source:'membership'},
 ]}));
 await page.route('**/api/v1/schools/*/classes*',route=>json(route,{classes:[],pagination:{page:1,limit:100,total:0,totalPages:1}}));
 await page.route('**/api/v1/reports/overview**',route=>json(route,{
  scope:{kind:'school',schoolId:'school-1',studentCount:10,sampledStudentCount:10,isTruncated:false,limits:{students:500,results:2000,attempts:3000},canDetail:false,canExport:true},
  assessment:{resultCount:5,sampledResultCount:5,resultsTruncated:false,attemptCount:5,sampledAttemptCount:5,attemptsTruncated:false,averageScore:75,passed:4,failed:1,passRate:80},
  weakestSkills:[],
 }));
 let detailRequests=0;let exportRequests=0;
 await page.route('**/api/v1/reports/results?**',route=>{detailRequests++;return json(route,{message:'Forbidden'},403)});
 await page.route('**/api/v1/reports/results.csv**',route=>{exportRequests++;return route.fulfill({status:403,body:'Forbidden'})});
 await page.route('**/api/v1/reports/results.xlsx**',route=>{exportRequests++;return route.fulfill({status:403,body:'Forbidden'})});
 await page.goto('/reports');
 await expect(page.getByText(/يتطلب صلاحيتي عرض التفاصيل والتصدير معًا/).first()).toBeVisible();
 await expect(page.getByRole('button',{name:'CSV',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Excel (XLSX)'})).toHaveCount(0);
 expect(detailRequests).toBe(0);expect(exportRequests).toBe(0);
 await page.getByTestId('report-print-preview-btn').click();
 const preview=page.getByTestId('report-print-preview');
 await expect(preview).toContainText('75%');
 await expect(preview).toContainText(/يتطلب صلاحيتي عرض التفاصيل والتصدير معًا/);
 await page.emulateMedia({media:'print'});
 const paper=page.locator('#professional-report-print');
 await expect(paper).toBeVisible();
 await expect(paper).not.toContainText('47%');
 const proof=await pdfProof(await page.pdf({path:test.info().outputPath('export-only-aggregate.pdf'),format:'A4',preferCSSPageSize:true}));
 expect(proof.compact).toContain('75%');expect(proof.compact).not.toContain('47%');
 expect(detailRequests).toBe(0);expect(exportRequests).toBe(0);
});
