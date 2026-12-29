import { expect, test, type Route } from '@playwright/test';

const admin={id:'owner-1',email:'owner@example.test',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const taxonomy={paths:[{id:'path-a',code:'A',name:'القدرات'},{id:'path-b',code:'B',name:'نافس'}],subjects:[{id:'subject-a',pathId:'path-a',code:'M',name:'الكمي'},{id:'subject-b',pathId:'path-b',code:'R',name:'القراءة'}]};
const json=(route:Route,body:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});

for(const width of [390,820,1440]){
 test(`owner content coverage retains exact scope and retry in RTL ${width}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,taxonomy));
  let reads=0,legacy=0,fail=true;
  await page.route('**/api/v1/reports/overview*',route=>{legacy++;return json(route,{},500)});
  await page.route('**/api/v1/reports/content-quality?*',route=>{
   reads++;const p=new URL(route.request().url()).searchParams;const pathId=p.get('pathId'),subjectId=p.get('subjectId');
   expect(p.get('limit')).toBe('50');
   if(subjectId==='subject-b'&&fail)return json(route,{},503);
   return json(route,{pathId,subjectId,page:Number(p.get('page')),limit:50,publishedQuestions:subjectId==='subject-a'?7:4,questionsWithoutDirectSkill:1,activeSkills:2,skillsWithoutQuestions:1,hasMore:false,items:[{skillId:subjectId==='subject-a'?'skill-a':'skill-b',name:subjectId==='subject-a'?'الكسور':'الاستيعاب',kind:'main',hasActiveChildren:false,publishedQuestionCount:0}]});
  });
  await page.goto('/admin-dashboard/reports?view=intelligence&tab=quality');
  await expect(page.getByRole('heading',{name:'جودة المحتوى وفجوات بنك الأسئلة'})).toBeVisible();
  await expect(page.getByLabel('مسار جودة المحتوى')).toBeVisible();
  expect(reads).toBe(0);expect(legacy).toBe(0);
  await page.getByLabel('مسار جودة المحتوى').selectOption('path-a');
  await page.getByLabel('مادة جودة المحتوى').selectOption('subject-a');
  await expect(page.getByText('الكسور',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'فتح بنك الأسئلة'})).toHaveAttribute('href','/admin-dashboard/questions?pathId=path-a&subjectId=subject-a&skillId=skill-a');
  await expect(page.getByText('لا توجد أسئلة منشورة',{exact:true})).toBeVisible();
  await page.getByLabel('مسار جودة المحتوى').selectOption('path-b');
  await expect(page.getByText('الكسور',{exact:true})).toHaveCount(0);
  await page.getByLabel('مادة جودة المحتوى').selectOption('subject-b');
  await expect(page.getByRole('alert').filter({hasText:'تعذر تحميل المؤشرات'})).toBeVisible();
  fail=false;await page.getByRole('button',{name:'إعادة المحاولة'}).click();
  await expect(page.getByText('الاستيعاب',{exact:true})).toBeVisible();
  await expect(page.getByText('الكسور',{exact:true})).toHaveCount(0);
  expect(legacy).toBe(0);expect(reads).toBe(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
  await page.screenshot({path:`test-results/g4-owner-content-quality-${width}.png`,fullPage:true});
 });
}

test('owner overview distinguishes sources, suppresses small cohorts and preserves tab scope',async({page})=>{
 await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,taxonomy));
 let qualityReads=0,overviewReads=0;
 await page.route('**/api/v1/reports/intelligence/overview?*',route=>{overviewReads++;const q=new URL(route.request().url()).searchParams;expect(q.get('days')).toBe('30');return json(route,{pathId:q.get('pathId'),subjectId:q.get('subjectId'),fromAt:'2026-11-29T10:00:00Z',asOf:'2026-12-29T10:00:00Z',minimumCohort:10,targetPopulationKnown:false,sources:[{source:'platform_direct_exam',suppressed:false,measuredStudents:12,distinctResponses:24,correctResponses:18,rawAccuracy:75},{source:'school_assigned_exam',suppressed:true,measuredStudents:null,distinctResponses:null,correctResponses:null,rawAccuracy:null}]})});
 await page.route('**/api/v1/reports/content-quality?*',route=>{qualityReads++;const q=new URL(route.request().url()).searchParams;return json(route,{pathId:q.get('pathId'),subjectId:q.get('subjectId'),page:1,limit:50,publishedQuestions:0,questionsWithoutDirectSkill:0,activeSkills:0,skillsWithoutQuestions:0,hasMore:false,items:[]})});
 await page.setViewportSize({width:390,height:844});await page.goto('/admin-dashboard/reports?view=intelligence&tab=overview&pathId=path-a&subjectId=subject-a');
 const direct=page.getByRole('region',{name:'اختبارات المنصة المباشرة'}),school=page.getByRole('region',{name:'اختبارات المدارس المسندة'});
 await expect(direct).toContainText('75%');await expect(school).toContainText('لا توجد عينة كافية للعرض');await expect(school).not.toContainText('%');
 await expect(page.getByText(/لا يتوفر مقام موثوق لكل الطلاب المستهدفين/)).toBeVisible();
 expect(overviewReads).toBe(1);expect(qualityReads).toBe(0);
 await page.getByRole('button',{name:'جودة المحتوى والفجوات'}).click();await expect(page.getByRole('region',{name:'ملخص المخزون المنشور'})).toBeVisible();
 await expect(page.getByLabel('مادة جودة المحتوى')).toHaveValue('subject-a');expect(qualityReads).toBe(1);expect(overviewReads).toBe(1);
 await page.getByRole('button',{name:'الصورة العامة'}).click();await expect(direct).toBeVisible();expect(overviewReads).toBe(2);
});

test('intelligence six real tabs load only their own scope and show missing calibration honestly',async({page})=>{
 await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,taxonomy));
 const base={pathId:'path-a',subjectId:'subject-a',asOf:'2026-12-29T10:00:00Z',fromAt:'2026-11-29T10:00:00Z',minimumCohort:10,page:1,limit:20,hasMore:false};
 const counts={skills:0,goals:0,schools:0};
 await page.route('**/api/v1/reports/intelligence/skills?*',route=>{counts.skills++;const q=new URL(route.request().url()).searchParams;return json(route,{...base,source:q.get('source'),minimumAnswers:5,items:[{skillId:'skill-a',name:'الكسور',kind:'main',suppressed:true,qualifiedStudents:null,uniqueResponses:null,meanObservedAccuracy:null}]})});
 await page.route('**/api/v1/reports/intelligence/goals?*',route=>{counts.goals++;return json(route,{...base,publishedVersions:1,draftVersions:1,plansSuppressed:true,activePlanStudents:null,activePlans:null,upcomingMinutes:null,goalCoverageShadowEnabled:false,items:[{goalId:'goal',version:'v1',policyVersion:'shadow',publishedAt:'2026-12-01T10:00:00Z',totalTargetSkills:10,subjectTargetSkills:3,minimumEvidence:3,maxEvidenceAgeDays:60,requiresReviewedFamilies:false}]})});
 await page.route('**/api/v1/reports/intelligence/schools?*',route=>{counts.schools++;return json(route,{...base,items:[{schoolId:'school-1',schoolName:'مدرسة ألف',suppressed:true,interventionStudents:null,interventions:null,studentsWithRecordedOutcome:null,studentsWithoutRecordedOutcome:null}]})});
 await page.setViewportSize({width:390,height:900});await page.goto('/admin-dashboard/reports?view=intelligence&tab=skills&pathId=path-a&subjectId=subject-a');
 const nav=page.getByRole('navigation',{name:'تبويبات ذكاء التعلم'});await expect(nav.getByRole('button')).toHaveCount(6);await expect(page.getByText('شواهد غير كافية للعرض',{exact:true})).toBeVisible();expect(counts).toEqual({skills:1,goals:0,schools:0});
 await nav.getByRole('button',{name:'الجاهزية والخطط'}).click();await expect(page.getByText(/لا توجد عينة كافية للعرض/)).toBeVisible();await expect(page.getByText('قراءة التغطية التجريبية غير مفعّلة')).toBeVisible();await expect(page.getByText(/3 من 10 مهارة هدف في هذه المادة/)).toBeVisible();expect(counts).toEqual({skills:1,goals:1,schools:0});
 await nav.getByRole('button',{name:'المدارس والتدخلات'}).click();await expect(page.getByText('مدرسة ألف',{exact:true})).toBeVisible();await expect(page.getByText('لا توجد عينة كافية للعرض.',{exact:true})).toBeVisible();expect(counts).toEqual({skills:1,goals:1,schools:1});
 await nav.getByRole('button',{name:'السياسات والمراقبة'}).click();await expect(page.getByRole('link',{name:'فتح مركز العمليات'})).toHaveAttribute('href','/admin-dashboard/operations');await expect(page.getByText('قراءة التغطية التجريبية غير مفعّلة')).toBeVisible();expect(counts).toEqual({skills:1,goals:2,schools:1});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
});

test('owner CTT diagnostic and new goal draft are explicit, scoped and never activate',async({page})=>{
 await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'owner-csrf'}));await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,taxonomy));
 await page.route('**/api/v1/taxonomy/admin/bootstrap',route=>json(route,{paths:taxonomy.paths.map(p=>({...p,status:'active'})),subjects:taxonomy.subjects.map(s=>({...s,status:'active'})),levels:[],skills:[{id:'skill-a',name:'مهارة الكسور',code:'F',subjectId:'subject-a',kind:'main',status:'active'},{id:'skill-sub',name:'فرع الكسور',code:'FS',subjectId:'subject-a',parentSkillId:'skill-a',kind:'sub',status:'active'}]}));
 const base={pathId:'path-a',subjectId:'subject-a',page:1,limit:50,hasMore:false};
 await page.route('**/api/v1/reports/content-quality?*',route=>json(route,{...base,publishedQuestions:2,questionsWithoutDirectSkill:0,activeSkills:2,skillsWithoutQuestions:0,items:[]}));
 await page.route('**/api/v1/assessments?*',route=>json(route,{items:[{id:'exam-a',title:'اختبار كمي',code:'EX',pathId:'path-a',subjectId:'subject-a',kind:'normal',normalMode:'exam',workflowStatus:'approved',ownerType:'platform',currentVersion:2,isPublished:true}],page:1,limit:50,hasMore:false}));
 let diagnostics=0,drafts=0;
 await page.route('**/api/v1/mastery/admin/item-statistics?*',route=>{diagnostics++;const q=new URL(route.request().url()).searchParams;expect(q.get('assessmentId')).toBe('exam-a');expect(q.get('assessmentVersion')).toBe('2');return json(route,{assessmentId:'exam-a',assessmentVersion:2,pathId:'path-a',subjectId:'subject-a',month:q.get('month'),policyVersion:'ctt-monthly-shadow-v1',status:'insufficient_cohort',includedLearners:null,minimumCohort:10,minimumComplete:40,calibrated:false,items:[]})});
 await page.route('**/api/v1/reports/intelligence/goals?*',route=>json(route,{...base,publishedVersions:0,draftVersions:drafts,plansSuppressed:true,minimumCohort:10,activePlanStudents:null,activePlans:null,upcomingMinutes:null,goalCoverageShadowEnabled:false,items:[]}));
 await page.route('**/api/v1/mastery/goal-policy-drafts',route=>{drafts++;expect(route.request().method()).toBe('POST');expect(route.request().headers()['x-csrf-token']).toBe('owner-csrf');const body=route.request().postDataJSON();expect(body.pathId).toBe('path-a');expect(body.skills).toEqual([{skillId:'skill-a',weight:1}]);return json(route,{...body,goalId:'draft-1',version:'v1',status:'draft',policyVersion:'shadow-v1'},201)});
 await page.goto('/admin-dashboard/reports?view=intelligence&tab=quality&pathId=path-a&subjectId=subject-a');await page.getByRole('button',{name:'فتح تشخيص الأسئلة'}).click();await page.getByLabel('اختيار اختبار للتحليل الإحصائي').selectOption('exam-a:2');expect(diagnostics).toBe(0);await page.getByRole('button',{name:'عرض التشخيص الوصفي'}).click();await expect(page.getByRole('region',{name:'نتيجة تشخيص الأسئلة'})).toContainText('لا تتوفر عينة قابلة للعرض');expect(diagnostics).toBe(1);
 await page.getByRole('button',{name:'السياسات والمراقبة'}).click();await page.getByRole('button',{name:'فتح محرر مسودة الهدف'}).click();await page.getByRole('checkbox',{name:/مهارة الكسور/}).check();await page.getByRole('checkbox',{name:/فرع الكسور/}).click();await expect(page.getByRole('alert').filter({hasText:'اختر المهارة الرئيسية أو مهاراتها الفرعية'})).toBeVisible();expect(drafts).toBe(0);
 await page.getByRole('button',{name:'حفظ مسودة الهدف فقط'}).click();await expect(page.getByText(/تم حفظ المسودة v1 دون نشر أو تفعيل/)).toBeVisible();await expect(page.getByText('قراءة التغطية التجريبية غير مفعّلة')).toBeVisible();await expect(page.getByRole('button',{name:'حفظ مسودة الهدف فقط'})).toBeDisabled();expect(drafts).toBe(1);
});

test('owner aggregate release hold is distinct from zero and content planning stays read-only',async({page})=>{
 await page.route('**/api/v1/auth/me',route=>json(route,{user:admin}));await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'owner-csrf'}));await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,taxonomy));
 await page.route('**/api/v1/taxonomy/admin/bootstrap',route=>json(route,{paths:taxonomy.paths.map(p=>({...p,status:'active'})),subjects:taxonomy.subjects.map(s=>({...s,status:'active'})),levels:[],skills:[{id:'skill-a',name:'مهارة الكسور',code:'F',subjectId:'subject-a',kind:'main',status:'active'}]}));
 const base={pathId:'path-a',subjectId:'subject-a',asOf:'2026-12-29T10:00:00Z',fromAt:'2026-11-29T10:00:00Z',minimumCohort:10,page:1,limit:20,hasMore:false,releaseStatus:'awaiting_privacy_policy'};
 await page.route('**/api/v1/reports/intelligence/overview?*',route=>json(route,{...base,targetPopulationKnown:false,sources:['platform_direct_exam','school_assigned_exam'].map(source=>({source,suppressed:true,measuredStudents:null,distinctResponses:null,correctResponses:null,rawAccuracy:null}))}));
 await page.route('**/api/v1/reports/intelligence/goals?*',route=>json(route,{...base,publishedVersions:1,draftVersions:0,plansSuppressed:true,activePlanStudents:null,activePlans:null,upcomingMinutes:null,goalCoverageShadowEnabled:false,items:[{goalId:'goal-a',version:'v1',policyVersion:'shadow-v1',publishedAt:'2026-12-01T00:00:00Z',totalTargetSkills:1,subjectTargetSkills:1,minimumEvidence:3,maxEvidenceAgeDays:60,requiresReviewedFamilies:false}]}));
 let previews=0;
 await page.route('**/api/v1/mastery/admin/content-priority-preview',route=>{previews++;expect(route.request().headers()['x-csrf-token']).toBe('owner-csrf');const b=route.request().postDataJSON();expect(b).toEqual({goalId:'goal-a',goalVersion:'v1',pathId:'path-a',subjectId:'subject-a',budgetMinutes:30,tasks:[{skillId:'skill-a',kind:'question_bank',required:20,effortMinutes:25,priorityPoints:7}]});return json(route,{...b,revision:'rev',asOf:base.asOf,tasks:[{...b.tasks[0],taskId:'skill-a:question_bank',available:4}],selectedTaskIds:['skill-a:question_bank'],deferred:[],minutes:25,priorityPoints:7})});
 await page.goto('/admin-dashboard/reports?view=intelligence&tab=overview&pathId=path-a&subjectId=subject-a');await expect(page.getByText(/المؤشرات المجمعة للطلاب محجوبة/)).toBeVisible();await expect(page.getByRole('region',{name:'اختبارات المنصة المباشرة'})).toContainText('البيانات محجوبة بسياسة الخصوصية');
 await page.getByRole('button',{name:'الجاهزية والخطط'}).click();
 await page.getByRole('button',{name:'فتح تخطيط أولويات المحتوى'}).click();
 await page.getByLabel('هدف تخطيط المحتوى').selectOption('goal-a:v1');await page.getByLabel('ميزانية تخطيط المحتوى').fill('30');await page.getByLabel('مهارة تخطيط المحتوى').selectOption('skill-a');await page.getByLabel('العدد المطلوب',{exact:true}).fill('20');await page.getByLabel('الجهد لتغطية الفجوة (دقائق)').fill('25');await page.getByLabel('نقاط الأولوية',{exact:true}).fill('7');await page.getByRole('button',{name:'إضافة بند تخطيط'}).click();expect(previews).toBe(0);await page.getByRole('button',{name:'معاينة أولويات المحتوى',exact:true}).click();await expect(page.getByRole('region',{name:'نتيجة تخطيط المحتوى'})).toContainText('المتاح 4 · المطلوب 20');expect(previews).toBe(1);await page.getByLabel('ميزانية تخطيط المحتوى').fill('40');await expect(page.getByRole('region',{name:'نتيجة تخطيط المحتوى'})).toHaveCount(0);expect(previews).toBe(1);
});
