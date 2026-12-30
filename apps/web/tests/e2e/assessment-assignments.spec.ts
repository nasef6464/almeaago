import{expect,test,type Page,type Route}from'@playwright/test';
const student={id:'student-1',email:'student@example.com',name:'طالب',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};
const attempt={id:'directed-attempt-1',assessmentId:'assessment-1',assessmentVersion:3,attemptNumber:1,status:'in_progress',title:'اختبار موجه',startedAt:'2026-09-28T03:00:00Z',expiresAt:null,submittedAt:null,showProgressBar:true,requireAnswerBeforeNext:false,allowQuestionReview:true,randomizeOptions:false,questions:[],answers:[]};
function json(r:Route,b:unknown,s=200){return r.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)})}
test('student sees only server-scoped directed assignments and starts canonical attempt on mobile',async({page})=>{await page.setViewportSize({width:390,height:844});await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));let mine=0;await page.route('**/api/v1/assessment-assignments/mine?**',r=>{mine++;return json(r,{items:[{assignmentId:'assignment-1',assessmentId:'assessment-1',assessmentVersion:3,title:'اختبار موجه',schoolId:'school-1',opensAt:null,closesAt:null,supervisorMessage:'اختبار هذا الأسبوع',attemptCount:0,maxAttempts:2,canStart:true}],page:1,limit:30,hasMore:false})});await page.route('**/api/v1/assessment-assignments/assignment-1/start',async r=>{expect(r.request().headers()['x-csrf-token']).toBe('csrf');const b=JSON.parse(r.request().postData()||'{}');expect(b.startKey.length).toBeGreaterThanOrEqual(8);return json(r,{attempt},201)});await page.route('**/api/v1/assessment-attempts/directed-attempt-1',r=>json(r,{attempt}));await page.goto('/assessment-assignments');await expect(page.getByRole('heading',{name:'الاختبارات الموجهة لك'})).toBeVisible();await expect(page.getByText('اختبار موجه')).toBeVisible();await expect(page.getByText('اختبار هذا الأسبوع')).toBeVisible();expect(mine).toBeGreaterThanOrEqual(1);expect(mine).toBeLessThanOrEqual(2);await page.getByRole('button',{name:'ابدأ التكليف'}).click();await expect(page).toHaveURL(/assessment-attempts\/directed-attempt-1/);await page.screenshot({path:'test-results/assessment-assignment-mobile.png',fullPage:true})});
test('non-student cannot issue learner assignment inventory request',async({page})=>{let mine=0;await page.route('**/api/v1/auth/me',r=>json(r,{user:{...student,role:'teacher',roles:['teacher']}}));await page.route('**/api/v1/assessment-assignments/mine?**',r=>{mine++;return json(r,{items:[]})});await page.goto('/assessment-assignments');await expect(page.getByText('هذه الشاشة مخصصة للطالب.')).toBeVisible();expect(mine).toBe(0)});

test('student shows only bounded pre-start instructions as text separate from supervisor message',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
 const base={assessmentId:'assessment',assessmentVersion:3,schoolId:'school-1',opensAt:null,closesAt:null,supervisorMessage:'رسالة المشرف هذا الأسبوع',attemptCount:0,maxAttempts:2,canStart:true,canResume:false};
 let reads=0,starts=0,externals=0;
 await page.route('https://media.example.invalid/instruction.png',r=>{externals++;return r.abort()});
 await page.route('**/api/v1/assessment-assignments/*/start',r=>{starts++;return json(r,{message:'Unexpected start'},400)});
 await page.route('**/api/v1/assessment-assignments/mine?**',r=>{reads++;return json(r,{items:[
  {...base,assignmentId:'available',title:'اختبار متاح',instructions:'اكتب خطوات الحل.\n<img src=https://media.example.invalid/instruction.png>'},
  {...base,assignmentId:'resumed',title:'اختبار مستأنف',canResume:true,instructions:'RESUMED-TEXT'},
  {...base,assignmentId:'closed',title:'اختبار مغلق',canStart:false,instructions:'CLOSED-TEXT'},
  {...base,assignmentId:'oversized',title:'اختبار بوصف زائد',instructions:'س'.repeat(4001)},
  {...base,assignmentId:'invalid',title:'اختبار بوصف غير صالح',instructions:{unexpected:'INVALID-TEXT'}},
 ],page:1,limit:30,hasMore:false})});
 await page.goto('/assessment-assignments');
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'اختبار متاح',exact:true})});
 await expect(card.getByText('تعليمات الاختبار',{exact:true})).toBeVisible();
 await expect(card).toContainText('اكتب خطوات الحل.');
 await expect(card).toContainText('<img src=https://media.example.invalid/instruction.png>');
 await expect(card).toContainText('رسالة المشرف هذا الأسبوع');
 await expect(card.locator('img')).toHaveCount(0);
 await expect(page.getByText('تعليمات الاختبار',{exact:true})).toHaveCount(1);
 await expect(page.locator('main')).not.toContainText('RESUMED-TEXT');
 await expect(page.locator('main')).not.toContainText('CLOSED-TEXT');
 expect(starts).toBe(0);expect(externals).toBe(0);expect(reads).toBeGreaterThanOrEqual(1);expect(reads).toBeLessThanOrEqual(2);
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
