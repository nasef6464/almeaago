import{expect,test,type Page,type Route}from'@playwright/test';

const teacher={id:'teacher-1',email:'teacher@example.com',name:'معلم الفصل',status:'active',avatarUrl:'',emailVerified:true,role:'teacher',roles:['teacher']};
const student={id:'student-1',email:'student@example.com',name:'طالب الفصل',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};
const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};

function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}
async function auth(page:Page,user:typeof teacher|typeof student|typeof admin){
 await page.route('**/api/v1/auth/me',route=>json(route,{user}));
 await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'csrf-token'}));
}

const baseSession={
 id:'session-1',schoolId:'school-1',classId:'class-1',subjectId:'subject-1',teacherId:'teacher-1',
 status:'draft',day:'',period:null,publishedMode:'single',activeBatchId:'',activeQuestionOrdinal:null,
 pinExpiresAt:'2026-09-28T12:30:00Z',revision:1,startedAt:null,endedAt:null,
 createdAt:'2026-09-28T09:00:00Z',updatedAt:'2026-09-28T09:00:00Z'
}as const;

test('teacher runs QR lobby roster attendance challenge reveal and immutable report',async({page})=>{
 await auth(page,teacher);
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{
  personas:{platformTrainer:false,schoolTeacher:true},
  schools:[{schoolId:'school-1',schoolName:'مدرسة المئة',source:'membership',assignments:[{
   assignmentId:'assignment-1',classId:'class-1',className:'الصف الأول',subjectId:'subject-1',studentCount:130
  }]}]
 }));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{
  paths:[{id:'path-1',code:'PATH',name:'المسار'}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MATH',name:'الرياضيات'}]
 }));
 let rosterReads=0;
 await page.route('**/api/v1/schools/school-1/roster?**',route=>{rosterReads++;return json(route,{
  members:[
   {userId:'student-1',name:'سارة',email:'sara@school.test',status:'active',roles:['student'],classIds:['class-1']},
   {userId:'student-2',name:'أحمد',email:'ahmad@school.test',status:'active',roles:['student'],classIds:['class-1']}
  ],pagination:{page:1,limit:100,total:130,totalPages:2}
 })});
 await page.route('**/api/v1/classroom/teacher/sessions',route=>json(route,{sessions:[]}));
 await page.route('**/api/v1/classroom/questions*',route=>json(route,{
  items:[{id:'question-1',version:3,questionType:'mcq',text:'٢ + ٢ = ؟',difficulty:'easy'}],
  page:1,limit:30,hasMore:false
 }));

 let state:any={...baseSession};
 let revealed=false;
 let attendanceRows:any[]=[
  {studentId:'student-1',studentName:'سارة',joinedAt:'2026-09-28T09:01:30Z',joinedMethod:'qr',attendanceStatus:'present',attendanceOverriddenBy:'',attendanceOverriddenAt:null},
  {studentId:'student-2',studentName:'أحمد',joinedAt:null,joinedMethod:'',attendanceStatus:'absent',attendanceOverriddenBy:'',attendanceOverriddenAt:null},
  ...Array.from({length:128},(_,i)=>({studentId:'student-'+(i+3),studentName:'طالب رقم '+(i+3),joinedAt:null,joinedMethod:'',attendanceStatus:'absent',attendanceOverriddenBy:'',attendanceOverriddenAt:null}))
 ];
 let challenge:any=null;
 let challengeConfigured=0,attendanceWrites=0;
 const headers:string[]=[];
 await page.route('**/api/v1/classroom/sessions',async route=>{
  if(route.request().method()!=='POST')return route.fallback();
  headers.push(route.request().headers()['x-csrf-token']||'');state={...baseSession};
  return json(route,{session:state,pin:'654321'},201);
 });
 await page.route('**/api/v1/classroom/sessions/session-1/start',route=>{
  headers.push(route.request().headers()['x-csrf-token']||'');state={...state,status:'live',revision:2,startedAt:'2026-09-28T09:01:00Z'};
  return json(route,{session:state});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/publish/0',route=>{
  headers.push(route.request().headers()['x-csrf-token']||'');state={...state,activeBatchId:'batch-1',activeQuestionOrdinal:0,revision:3};
  return json(route,{session:state});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/presentation',route=>json(route,{presentation:{
  sessionId:'session-1',status:state.status,publishedMode:'single',activeBatchId:state.activeBatchId,
  activeQuestionOrdinal:state.activeQuestionOrdinal,challenge,
  questions:state.activeQuestionOrdinal===0?[{
   ordinal:0,questionId:'question-1',questionVersion:3,text:'٢ + ٢ = ؟',imageAssetId:'',imageAlt:'',
   optionsEmbeddedInImage:false,options:[{index:0,text:'٣',assetId:''},{index:1,text:'٤',assetId:''}],
   difficulty:'easy',revealed,correctOptionIndex:revealed?1:null,explanation:revealed?'لأن ٢ + ٢ = ٤':'',selectedOptionIndex:null
  }]:[],
  aggregate:{sessionId:'session-1',status:state.status,activeBatchId:state.activeBatchId,activeQuestionOrdinal:state.activeQuestionOrdinal,joinedCount:1,questions:state.activeQuestionOrdinal===0?[{ordinal:0,questionId:'question-1',responseCount:1,correctCount:1,distribution:{'0':0,'1':1}}]:[]}
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/attendance',route=>{
  const summary={expected:attendanceRows.length,joined:attendanceRows.filter(x=>x.joinedAt).length,present:attendanceRows.filter(x=>x.attendanceStatus==='present').length,late:attendanceRows.filter(x=>x.attendanceStatus==='late').length,absent:attendanceRows.filter(x=>x.attendanceStatus==='absent').length,excused:attendanceRows.filter(x=>x.attendanceStatus==='excused').length};
  return json(route,{attendance:{sessionId:'session-1',...summary,rows:attendanceRows}});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/participants/student-121/attendance',route=>{
  headers.push(route.request().headers()['x-csrf-token']||'');attendanceWrites++;
  const body=route.request().postDataJSON() as{status:string};expect(body.status).toBe('excused');
  attendanceRows=attendanceRows.map(x=>x.studentId==='student-121'?{...x,attendanceStatus:'excused',attendanceOverriddenBy:'teacher-1',attendanceOverriddenAt:'2026-09-28T09:03:00Z'}:x);
  return json(route,{participant:attendanceRows[120]});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/competition',route=>json(route,{competition:{
  state:challenge||{sessionId:'session-1',activeBatchId:'',competitionEnabled:false,challengeDurationSeconds:null,timerStartedAt:null,timerEndsAt:null,expired:false,serverNow:new Date().toISOString()},
  participantCount:challenge?2:0,
  leaderboard:challenge?[{rank:1,studentId:'student-1',answered:1,correct:1,accuracy:100,score:100,lastSubmittedAt:'2026-09-28T09:04:00Z'},{rank:2,studentId:'student-2',answered:1,correct:0,accuracy:0,score:0,lastSubmittedAt:'2026-09-28T09:04:10Z'}]:[],
  podium:[],scoring:{correctAnswerPoints:100,speedBonus:false}
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/competition/configure',route=>{
  headers.push(route.request().headers()['x-csrf-token']||'');challengeConfigured++;
  const body=route.request().postDataJSON() as{durationSeconds:number};expect(body.durationSeconds).toBe(60);
  const now=new Date();challenge={sessionId:'session-1',activeBatchId:'batch-1',competitionEnabled:true,challengeDurationSeconds:60,timerStartedAt:now.toISOString(),timerEndsAt:new Date(now.getTime()+60_000).toISOString(),expired:false,serverNow:now.toISOString()};
  return json(route,{challenge});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/reveal/0',route=>{
  headers.push(route.request().headers()['x-csrf-token']||'');revealed=true;
  return json(route,{question:{ordinal:0,batchId:'batch-1',questionId:'question-1',questionVersion:3,publishedAt:'2026-09-28T09:02:00Z',revealedAt:'2026-09-28T09:05:00Z'}});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/end',route=>{
  headers.push(route.request().headers()['x-csrf-token']||'');state={...state,status:'ended',activeBatchId:'',activeQuestionOrdinal:null,endedAt:'2026-09-28T09:10:00Z'};
  return json(route,{report:{
   sessionId:'session-1',schoolId:'school-1',classId:'class-1',subjectId:'subject-1',teacherId:'teacher-1',status:'ended',
   startedAt:'2026-09-28T09:01:00Z',endedAt:'2026-09-28T09:10:00Z',durationMinutes:9,
   roster:{expected:130,joined:1,absentFromSession:129,present:1,late:0,absent:128,excused:1},
   attendance:attendanceRows.map(x=>({studentId:x.studentId,studentName:x.studentName,status:x.attendanceStatus,joinedAt:x.joinedAt,joinedMethod:x.joinedMethod,attendanceOverriddenBy:x.attendanceOverriddenBy,attendanceOverriddenAt:x.attendanceOverriddenAt})),
   batches:[],questions:[],totals:{responses:1,correct:1}
  },finalizedAt:'2026-09-28T09:10:00Z'});
 });

 await page.goto('/school-teacher-dashboard/classroom');
 await expect(page.getByRole('heading',{name:'الفصل الذكي'})).toBeVisible();
 await page.getByRole('button',{name:/٢ \+ ٢/}).click();
 await page.getByRole('button',{name:'إنشاء الحصة'}).click();
 await expect(page.getByText('654321')).toBeVisible();
 await expect(page.getByTestId('classroom-join-qr')).toBeVisible();
 await page.getByRole('button',{name:'بدء الحصة'}).click();
 await page.getByRole('button',{name:'نشر السؤال الأول'}).click();
 await expect(page.getByTestId('classroom-attendance')).toContainText('سارة');
 await expect(page.getByTestId('classroom-attendance')).toContainText('طالب رقم 121');
 await expect(page.getByText('1 من 130 طالب',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:/إدارة الكشف/}).click();
 const drawer=page.getByRole('dialog',{name:'حضور وغياب الطلاب اللحظي'});
 await drawer.getByPlaceholder('بحث باسم الطالب…').fill('طالب رقم 121');
 await drawer.getByLabel('تغيير حضور طالب رقم 121').selectOption('excused');
 await drawer.getByRole('button',{name:'إغلاق',exact:true}).click();
 expect(rosterReads).toBe(0);
 await expect.poll(()=>attendanceWrites).toBe(1);
 await expect(page.getByTestId('classroom-attendance')).toContainText('بعذر 1');
 await page.getByRole('button',{name:'بدء التحدي'}).click();
 await expect.poll(()=>challengeConfigured).toBe(1);
 await expect(page.getByTestId('classroom-challenge')).toContainText('100');
 await expect(page.getByTestId('classroom-challenge')).toContainText('سارة');
 await page.getByRole('button',{name:'إظهار الحل'}).click();
 await expect(page.getByText('لأن ٢ + ٢ = ٤')).toBeVisible();
 await page.getByRole('button',{name:'إنهاء الحصة وحفظ التقرير'}).click();
 await expect(page.getByRole('heading',{name:'التقرير النهائي'})).toBeVisible();
 await expect(page.getByText('بعذر',{exact:true}).first()).toBeVisible();
 await page.emulateMedia({media:'print'});
 const sessionSheet=page.locator('body > #classroom-session-report-print');
 await expect(sessionSheet).toBeVisible();
 await expect(sessionSheet).toContainText('سجل الحضور الرسمي للحصة (130)');
 await expect(sessionSheet).toContainText('طالب رقم 121');
 await expect(sessionSheet.locator('button')).toHaveCount(0);
 await expect(page.locator('body > :visible')).toHaveCount(1);
 const sessionPdf=await page.pdf({format:'A4',preferCSSPageSize:true});
 expect(sessionPdf.length).toBeGreaterThan(1000);
 await page.emulateMedia({media:'screen'});
 expect(headers.every(x=>x==='csrf-token')).toBeTruthy();
 await page.screenshot({path:'test-results/classroom-teacher-desktop.png',fullPage:true});
});

test('student joins from QR, revises answer, and restores server truth after reconnect',async({page})=>{
 test.setTimeout(60000);
 await auth(page,student);
 await page.setViewportSize({width:390,height:844});
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 const live={...baseSession,status:'live',activeBatchId:'batch-1',activeQuestionOrdinal:0,revision:3,startedAt:'2026-09-28T09:01:00Z'};
 let selected:number|null=null;let answerWrites=0;let qrJoinBody:any=null;
 await page.route('**/api/v1/media/assets/stem-fixture', route=>json(route,{asset:{id:'stem-fixture',publicUrl:'https://example.invalid/stem.svg',status:'active',mimeType:'image/svg+xml'}}));
 await page.route('https://example.invalid/stem.svg', route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="220" height="140" fill="white" stroke="black"/></svg>'}));
 await page.route('**/api/v1/media/assets/choice-fixture', route=>json(route,{asset:{id:'choice-fixture',publicUrl:'https://example.invalid/choice.svg',status:'active',mimeType:'image/svg+xml'}}));
 await page.route('https://example.invalid/choice.svg', route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100"><rect width="100" height="80" fill="white" stroke="black"/></svg>'}));
 let joinByPinHeader='',joinHeader='',answerHeader='';
 await page.route('**/api/v1/classroom/join-by-pin',route=>{
  joinByPinHeader=route.request().headers()['x-csrf-token']||'';qrJoinBody=route.request().postDataJSON();
  return json(route,{participant:{sessionId:'session-1',studentId:'student-1',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'qr',attendanceStatus:'present'},session:live});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/join',route=>{
  joinHeader=route.request().headers()['x-csrf-token']||'';
  return json(route,{participant:{sessionId:'session-1',studentId:'student-1',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'qr',attendanceStatus:'present'},session:live});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/current',route=>{const now=new Date();return json(route,{state:{
  sessionId:'session-1',status:'live',publishedMode:'single',activeBatchId:'batch-1',activeQuestionOrdinal:0,
  challenge:{sessionId:'session-1',activeBatchId:'batch-1',competitionEnabled:true,challengeDurationSeconds:120,timerStartedAt:now.toISOString(),timerEndsAt:new Date(now.getTime()+120_000).toISOString(),expired:false,serverNow:now.toISOString()},
  questions:[{ordinal:0,questionId:'question-1',questionVersion:3,text:'احسب $\\frac{1}{2} + \\sqrt{4}$ ثم اختر',imageAssetId:'stem-fixture',imageAlt:'رسم نص السؤال',
   passage:'اقرأ القطعة: $x^2$',learnerPresentation:{mathDirection:'rtl',optionLabelStyle:'arabic'},
   optionsEmbeddedInImage:false,options:[{index:0,text:'$\\frac{1}{2}$',assetId:''},{index:1,text:'$\\sqrt{9}$',assetId:'choice-fixture'},{index:2,text:'ج)',assetId:'choice-fixture'},{index:3,text:'ب)',assetId:'choice-fixture'}],
   difficulty:'easy',revealed:false,correctOptionIndex:null,explanation:'',selectedOptionIndex:selected}]
 }});});
 await page.route('**/api/v1/classroom/sessions/session-1/answers/0',route=>{
  answerHeader=route.request().headers()['x-csrf-token']||'';answerWrites++;
  const body=route.request().postDataJSON() as{selectedOptionIndex:number};selected=body.selectedOptionIndex;
  return json(route,{response:{questionOrdinal:0,selectedOptionIndex:selected,submittedAt:'2026-09-28T09:04:00Z'}});
 });

 await page.goto('/classroom/join?pin=654321');
 await expect.poll(()=>new URL(page.url()).pathname).toBe('/classroom/session-1');
 await expect.poll(()=>qrJoinBody).toMatchObject({pin:'654321',method:'qr'});
 await expect(page.getByRole('heading',{name:'الحصة التفاعلية'})).toBeVisible();
 await expect(page.getByText('اقرأ القطعة')).toBeVisible();
 await expect(page.locator('.question-rich-content .almeaa-rtl-math').first()).toBeVisible();
 await expect(page.getByTestId('classroom-answer-0-0').locator('.almeaa-rtl-math').first()).toBeVisible();
 await expect(page.getByRole('group',{name:'الاختيارات'})).toBeVisible();
 const stem=page.getByRole('img',{name:'رسم نص السؤال'});
 await expect.poll(()=>stem.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBe(240);
 await expect(page.getByTestId('classroom-answer-0-2').locator('.choice-fit-text')).toHaveCount(0);
 await expect(page.getByTestId('classroom-answer-0-3').locator('.choice-fit-text')).toHaveText('ب)');
 const optionArt=page.getByRole('img',{name:'صورة الخيار ب'});
 await expect(optionArt).toBeVisible();
 await expect.poll(()=>optionArt.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBe(120);
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:844});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await expect(page.getByRole('group',{name:'الاختيارات'})).toBeVisible();
  await expect(page.locator('.learner-stem-layout')).toHaveCSS('flex-direction',width===390?'column':'row');
 }
 await page.setViewportSize({width:390,height:844});
 await optionArt.click();
 await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
 expect(answerWrites).toBe(0);
 await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
 await expect(page.getByText('تم كشف الحل بواسطة المعلم')).toHaveCount(0);
 await expect(page.getByTestId('student-challenge-timer')).toBeVisible();
 await page.getByTestId('classroom-answer-0-0').click();
 await expect.poll(()=>selected).toBe(0);
 await page.getByTestId('classroom-answer-0-1').click();
 await expect.poll(()=>selected).toBe(1);
 expect(answerWrites).toBe(2);
 await page.reload();
 await expect(page.getByTestId('classroom-answer-0-1')).toHaveAttribute('aria-pressed','true');
 await expect(page.getByText('تم كشف الحل بواسطة المعلم')).toHaveCount(0);
 expect(joinByPinHeader).toBe('csrf-token');expect(joinHeader).toBe('csrf-token');expect(answerHeader).toBe('csrf-token');
 await page.screenshot({path:'test-results/classroom-student-mobile.png',fullPage:true});
});

test('student embedded artwork keeps independent passage, stem and explicit option text without revealing answer',async({page})=>{
 test.setTimeout(60000);
 await auth(page,student);
 await page.setViewportSize({width:390,height:844});
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 const live={...baseSession,status:'live',activeBatchId:'batch-1',activeQuestionOrdinal:0,revision:3,startedAt:'2026-09-28T09:01:00Z'};
 let selected:number|null=null;
 let writes=0;
 await page.route('**/api/v1/media/assets/stem-fixture',route=>json(route,{asset:{id:'stem-fixture',publicUrl:'https://example.invalid/stem.svg',status:'active',mimeType:'image/svg+xml'}}));
 await page.route('https://example.invalid/stem.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100"><rect width="100" height="80" fill="white" stroke="black"/></svg>'}));
 await page.route('**/api/v1/classroom/sessions/session-1/join',route=>json(route,{participant:{sessionId:'session-1',studentId:'student-1',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'dashboard_cta',attendanceStatus:'present'},session:live}));
 await page.route('**/api/v1/classroom/sessions/session-1/current',route=>json(route,{state:{
  sessionId:'session-1',status:'live',publishedMode:'single',activeBatchId:'batch-1',activeQuestionOrdinal:0,challenge:null,
  questions:[{ordinal:0,questionId:'embedded-question',questionVersion:3,text:'اختر الرسم المناسب للمعطى',imageAssetId:'stem-fixture',imageAlt:'الرسم المتضمن الخيارات',
   passage:'قطعة مستقلة لا توجد في الصورة',learnerPresentation:{mathDirection:'rtl',optionLabelStyle:'arabic',showOptionText:true},
   optionsEmbeddedInImage:true,options:[{index:0,text:'القيمة الأولى',assetId:''},{index:1,text:'القيمة الثانية',assetId:''}],
   difficulty:'easy',revealed:false,correctOptionIndex:null,explanation:'',selectedOptionIndex:selected}]
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/answers/0',route=>{
  writes++; const body=route.request().postDataJSON(); selected=body.selectedOptionIndex;
  return json(route,{response:{questionOrdinal:0,selectedOptionIndex:selected,submittedAt:'2026-09-28T09:04:00Z'}});
 });
 await page.goto('/classroom/session-1');
 await expect(page.getByText('قطعة مستقلة لا توجد في الصورة')).toBeVisible();
 await expect(page.getByText('اختر الرسم المناسب للمعطى')).toBeVisible();
 await expect(page.getByRole('img',{name:'الرسم المتضمن الخيارات'})).toBeVisible();
 const first=page.getByTestId('classroom-answer-0-0'), second=page.getByTestId('classroom-answer-0-1');
 await expect(first).toContainText('أ');
 await expect(first).toContainText('القيمة الأولى');
 await expect(second).toContainText('ب');
 await expect(second).toContainText('القيمة الثانية');
 await expect(first).not.toHaveClass(/border-emerald/);
 await expect(second).not.toHaveClass(/border-emerald/);
 await expect(page.getByText('تم كشف الحل من المعلم')).toHaveCount(0);
 await second.click();
 await expect.poll(()=>selected).toBe(1);
 await expect(second).toHaveAttribute('aria-pressed','true');
 expect(writes).toBe(1);
 await expect(second).not.toHaveClass(/border-emerald/);
 await expect(page.getByText('طريقة الحل والشرح المعتمد:')).toHaveCount(0);
});

test('projector lobby exposes PIN and QR without student identity',async({page})=>{
 await auth(page,teacher);
 await page.addInitScript(()=>sessionStorage.setItem('almeaa:classroom:pin:session-1','654321'));
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 await page.route('**/api/v1/classroom/sessions/session-1/presentation',route=>json(route,{presentation:{
  sessionId:'session-1',status:'live',publishedMode:'single',activeBatchId:'',activeQuestionOrdinal:null,questions:[],challenge:null,
  aggregate:{sessionId:'session-1',status:'live',activeBatchId:'',activeQuestionOrdinal:null,joinedCount:0,questions:[]}
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/presentation?view=projector',route=>json(route,{status:'live',progress:[{studentId:'student-1',studentName:'سارة',answered:1,expected:1},{studentId:'student-2',studentName:'طالب ثان',answered:0,expected:1}]}));
 await page.goto('/classroom/session-1/projector');
 // Names/completion are hidden in question mode and appear only after the
 // teacher explicitly opens progress; answers and grades stay hidden.
 await expect(page.getByText('سارة',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'متابعة الإنجاز'}).click();
 await expect(page.getByText('سارة',{exact:true})).toBeVisible();
 await expect(page.getByText('طالب ثان',{exact:true})).toBeVisible();
 await expect(page.getByText('أكمل',{exact:true})).toBeVisible();
 await expect(page.getByText('بانتظار الإجابة',{exact:true})).toBeVisible();
 await expect(page.getByText('درجة',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'رمز الدخول'}).click();
 await expect(page.getByTestId('classroom-join-qr')).toBeVisible();
 await expect(page.locator('section').getByText('654321',{exact:true})).toBeVisible();
 await expect(page.getByText('سارة',{exact:true})).toHaveCount(0);
 await page.screenshot({path:'test-results/classroom-projector-lobby.png',fullPage:true});
});

test('platform admin controls SMART_CLASSROOM school module with csrf',async({page})=>{
 await auth(page,admin);
 await page.route('**/api/v1/schools?**',route=>json(route,{
  schools:[{id:'school-1',code:'SCH-1',name:'مدرسة المئة',status:'active'}],
  pagination:{page:1,limit:100,total:1,totalPages:1}
 }));
 await page.route('**/api/v1/school-contracts/school-1',async route=>{
  if(route.request().method()==='GET')return json(route,{message:'not found'},404);
  const body=route.request().postDataJSON() as{modules:string[];expectedRevision:number};
  expect(route.request().headers()['x-csrf-token']).toBe('csrf-token');
  expect(body.modules).toContain('SMART_CLASSROOM');expect(body.expectedRevision).toBe(0);
  return json(route,{contract:{id:'contract-1',schoolId:'school-1',status:'active',modules:body.modules,validFrom:null,validUntil:null,revision:1,createdAt:'2026-09-28T09:00:00Z',updatedAt:'2026-09-28T09:00:00Z'}});
 });
 await page.goto('/admin-dashboard/classroom');
 await expect(page.getByRole('heading',{name:'تفعيل الفصل الذكي للمدارس'})).toBeVisible();
 await expect(page.getByLabel('تفعيل الفصل الذكي')).not.toBeChecked();
 await page.getByLabel('تفعيل الفصل الذكي').check();
 await page.getByRole('button',{name:'حفظ العقد'}).click();
 await expect(page.getByText('تم تفعيل Smart Classroom بعقد المدرسة.')).toBeVisible();
});

test('M4 teacher tools: whiteboard, live poll, roster drawer, remedial scheduler, xAPI & RTL viewports',async({page})=>{
 await auth(page,teacher);
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{
  personas:{platformTrainer:false,schoolTeacher:true},
  schools:[{schoolId:'school-1',schoolName:'مدرسة المئة',source:'membership',assignments:[{
   assignmentId:'assignment-1',classId:'class-1',className:'الصف الأول',subjectId:'subject-1',studentCount:2
  }]}]
 }));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{
  paths:[{id:'path-1',code:'PATH',name:'المسار'}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MATH',name:'الرياضيات'}]
 }));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=full',route=>json(route,{
  paths:[{id:'path-1',code:'PATH',name:'المسار'}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MATH',name:'الرياضيات'}],
  skills:[{id:'skill-1',subjectId:'subject-1',code:'SK1',name:'جمع الكسور',description:'',kind:'main',sortOrder:1}]
 }));
 await page.route('**/api/v1/schools/school-1/roster?**',route=>json(route,{
  members:[
   {userId:'student-1',name:'سارة',email:'sara@school.test',status:'active',roles:['student'],classIds:['class-1']},
   {userId:'student-2',name:'أحمد',email:'ahmad@school.test',status:'active',roles:['student'],classIds:['class-1']}
  ],pagination:{page:1,limit:100,total:2,totalPages:1}
 }));
 const liveSession={...baseSession,status:'live',activeBatchId:'batch-1',activeQuestionOrdinal:0,revision:2,startedAt:'2026-09-28T09:01:00Z'};
 let sessionEnded=false;
 await page.route('**/api/v1/classroom/teacher/sessions',route=>json(route,{sessions:[liveSession]}));
 await page.route('**/api/v1/classroom/questions*',route=>json(route,{
  items:[{id:'question-1',version:3,questionType:'mcq',text:'٢ + ٢ = ؟',difficulty:'easy'}],
  page:1,limit:30,hasMore:false
 }));
 await page.route('**/api/v1/classroom/sessions/session-1/presentation',route=>json(route,{presentation:{
  sessionId:'session-1',status:sessionEnded?'ended':'live',publishedMode:'single',activeBatchId:'batch-1',activeQuestionOrdinal:0,challenge:null,
  questions:[{ordinal:0,questionId:'question-1',questionVersion:3,text:'٢ + ٢ = ؟',imageAssetId:'',imageAlt:'',optionsEmbeddedInImage:false,options:[{index:0,text:'٣',assetId:''},{index:1,text:'٤',assetId:''}],difficulty:'easy',revealed:true,correctOptionIndex:1,explanation:'١. نجمع ٢ + ٢ = ٤',selectedOptionIndex:null}],
  aggregate:{sessionId:'session-1',status:'live',activeBatchId:'batch-1',activeQuestionOrdinal:0,joinedCount:2,questions:[{ordinal:0,questionId:'question-1',responseCount:2,correctCount:1,distribution:{'0':1,'1':1}}]}
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/attendance',route=>json(route,{attendance:{
  sessionId:'session-1',expected:2,joined:2,present:2,late:0,absent:0,excused:0,
  rows:[
   {studentId:'student-1',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'qr',attendanceStatus:'present',attendanceOverriddenBy:'',attendanceOverriddenAt:null},
   {studentId:'student-2',joinedAt:'2026-09-28T09:01:30Z',joinedMethod:'pin',attendanceStatus:'present',attendanceOverriddenBy:'',attendanceOverriddenAt:null}
  ]
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/competition',route=>json(route,{competition:{
  state:{sessionId:'session-1',activeBatchId:'batch-1',competitionEnabled:false,challengeDurationSeconds:null,timerStartedAt:null,timerEndsAt:null,expired:false,serverNow:new Date().toISOString()},
  participantCount:0,leaderboard:[],podium:[],scoring:{correctAnswerPoints:100,speedBonus:false}
 }}));
 let wbSaved=0;
 await page.route('**/api/v1/classroom/sessions/session-1/whiteboard',async route=>{
  if(route.request().method()==='GET')return json(route,{whiteboard:{sessionId:'session-1',theme:'math_grid',elements:[],revision:1,updatedBy:'',updatedAt:null}});
  wbSaved++;
  const body=route.request().postDataJSON() as{theme:string;elements:unknown[]};
  return json(route,{whiteboard:{sessionId:'session-1',theme:body.theme,elements:body.elements,revision:wbSaved+1,updatedBy:'teacher-1',updatedAt:new Date().toISOString()}});
 });
 let raisedHands=['student-1'];
 await page.route('**/api/v1/classroom/sessions/session-1/hand-raise',route=>json(route,{
  raisedHands,rows:raisedHands.map(id=>({sessionId:'session-1',studentId:id,studentName:'سارة',raisedAt:new Date().toISOString()})),myHandRaised:false
 }));
 await page.route('**/api/v1/classroom/sessions/session-1/hand-raise/student-1/lower',route=>{
  raisedHands=[];return json(route,{raised:false,studentId:'student-1'});
 });
 let pollClosed=false;
 await page.route('**/api/v1/classroom/sessions/session-1/polls/active',route=>json(route,{poll:null}));
 await page.route('**/api/v1/classroom/sessions/session-1/polls',route=>{
  const body=route.request().postDataJSON() as{type:string;prompt:string;options:string[];timeLimitSeconds:number};
  return json(route,{poll:{id:'poll-1',sessionId:'session-1',type:body.type,prompt:body.prompt,options:body.options,correctOptionIndex:0,timeLimitSeconds:body.timeLimitSeconds,status:'active',startedAt:new Date().toISOString(),closedAt:null,counts:{'0':1,'1':0},totalVotes:1,myVote:null}},201);
 });
 await page.route('**/api/v1/classroom/sessions/session-1/polls/poll-1/close',route=>{
  pollClosed=true;
  return json(route,{poll:{id:'poll-1',sessionId:'session-1',type:'options_4',prompt:'تصويت تجريبي',options:['أ','ب'],correctOptionIndex:0,timeLimitSeconds:45,status:'closed',startedAt:new Date().toISOString(),closedAt:new Date().toISOString(),counts:{'0':1,'1':0},totalVotes:1,myVote:null}});
 });
 const schedules:any[]=[];
 await page.route('**/api/v1/classroom/remedial-schedules*',route=>json(route,{schedules}));
 await page.route('**/api/v1/classroom/sessions/session-1/remedial-schedule',route=>{
  const body=route.request().postDataJSON() as any;
  const created={id:'rem-1',sourceSessionId:'session-1',schoolId:'school-1',classId:'class-1',subjectId:'subject-1',teacherId:'teacher-1',skillId:body.skillId,skillName:body.skillName,title:body.title,scheduledAt:body.scheduledAt,durationMinutes:body.durationMinutes,provider:body.provider,meetingUrl:body.meetingUrl||'',targetStudentIds:body.targetStudentIds||[],status:'scheduled',createdAt:new Date().toISOString()};
  schedules.push(created);
  return json(route,{schedule:created},201);
 });
 await page.route('**/api/v1/classroom/sessions/session-1/xapi',route=>json(route,{statements:[{
  id:'pg-join-session-1-student-1',timestamp:new Date().toISOString(),
  actor:{name:'سارة',account:{homePage:'https://almeaa.com/users',name:'student-1'}},
  verb:{id:'http://adlnet.gov/expapi/verbs/launched',display:{'ar-SA':'انضم للحصة الذكية','en-US':'launched'}},
  object:{id:'https://almeaa.com/classroom/sessions/session-1',definition:{name:{'ar-SA':'حصة تفاعلية #session-1'}}}
 }]}));
 await page.route('**/api/v1/classroom/sessions/session-1/end',route=>{
  sessionEnded=true;
  return json(route,{report:{
   sessionId:'session-1',schoolId:'school-1',classId:'class-1',subjectId:'subject-1',teacherId:'teacher-1',status:'ended',
   startedAt:'2026-09-28T09:01:00Z',endedAt:'2026-09-28T09:10:00Z',durationMinutes:9,
   roster:{expected:2,joined:2,absentFromSession:0,present:2,late:0,absent:0,excused:0},
   attendance:[
    {studentId:'student-1',studentName:'سارة',status:'present',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'qr',attendanceOverriddenBy:'',attendanceOverriddenAt:null},
    {studentId:'student-2',studentName:'أحمد',status:'present',joinedAt:'2026-09-28T09:01:30Z',joinedMethod:'pin',attendanceOverriddenBy:'',attendanceOverriddenAt:null}
   ],
   batches:[],
   studentResponses:[0,1,2].flatMap(ordinal=>[
    {studentId:'student-1',ordinal,selectedOptionIndex:0,correct:false},
    {studentId:'student-2',ordinal,selectedOptionIndex:1,correct:true}
   ]),
   questions:[0,1,2].map(ordinal=>({ordinal,questionId:'question-'+(ordinal+1),questionVersion:3,publishedAt:'2026-09-28T09:02:00Z',answered:2,correct:1,wrong:1,unanswered:0,distribution:{'0':1,'1':1},skillIds:['skill-1']})),
   totals:{responses:6,correct:3}
  },finalizedAt:'2026-09-28T09:10:00Z'});
 });

 // Check RTL layout without horizontal overflow across 390, 820, 1440
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:900});
  await page.goto('/school-teacher-dashboard/classroom');
  await expect(page.getByRole('heading',{name:'الفصل الذكي'})).toBeVisible();
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
 }

 // Mobile remote visible at 390px
 await page.setViewportSize({width:390,height:844});
 await expect(page.getByLabel('شريط تحكم المعلم المتنقل بالجوال')).toBeVisible();

 // Desktop checks: Roster drawer + hand-lower, Push drawer, Whiteboard text+formula, Poll, PostSessionReport (Skill + Remedial + xAPI)
 await page.setViewportSize({width:1440,height:900});
 await page.getByRole('button',{name:/إدارة الكشف/}).click();
 await expect(page.getByText('حضور وغياب الطلاب اللحظي')).toBeVisible();
 await page.getByRole('dialog').first().getByRole('button').first().click().catch(async()=>{await page.locator('button:has-text("✕")').first().click();});
 if(raisedHands.length>0){await page.locator('button:has-text("✕")').first().click();}
 await expect.poll(()=>raisedHands.length).toBe(0);

 await page.getByRole('button',{name:'فتح السبورة الذكية'}).click();
 await expect(page.getByTestId('classroom-whiteboard')).toBeVisible();
 await page.getByLabel('ملاحظة نصية').click();
 const canvasBox=await page.locator('[data-testid="classroom-whiteboard"] canvas').boundingBox();
 if(canvasBox){await page.mouse.click(canvasBox.x+60,canvasBox.y+60);}
 await page.getByLabel('إدخال نص على السبورة').fill('ملاحظة اختبار');
 await page.getByRole('button',{name:'إضافة'}).click();
 await expect.poll(()=>wbSaved).toBeGreaterThanOrEqual(1);

 await page.getByRole('button',{name:'تصويت سريع'}).click();
 await page.getByLabel('نص السؤال اللحظي:').fill('هل الفكرة واضحة؟');
 await page.getByRole('button',{name:'إطلاق السؤال اللحظي الآن'}).click();
 await expect(page.getByTestId('classroom-live-poll')).toContainText('هل الفكرة واضحة؟');
 await page.getByRole('button',{name:'إغلاق التصويت'}).click();
 await expect.poll(()=>pollClosed).toBe(true);

 await page.getByRole('button',{name:'إنهاء الحصة وحفظ التقرير'}).click();
 await expect(page.getByRole('heading',{name:'التقرير النهائي'})).toBeVisible();
 await page.getByRole('button',{name:'خريطة المهارات وحصص الدعم'}).click();
 // The hidden print sheet repeats the skill name; assert the visible card.
 await expect(page.getByText('جمع الكسور',{exact:true}).filter({visible:true})).toBeVisible();
 await page.getByRole('button',{name:/جدولة حصة دعم/}).click();
 await page.getByRole('button',{name:'اعتماد وجدولة حصة الدعم فوراً'}).click();
 await expect(page.getByText(/حصص الدعم المجدولة لهذه الجلسة/)).toBeVisible();
 expect(schedules[0].targetStudentIds).toEqual(['student-1']);

 await page.getByRole('button',{name:'سجل نشاط xAPI'}).click();
 await expect(page.getByText('انضم للحصة الذكية',{exact:true})).toHaveCount(1);
});

test('teacher QR modal has dialog ARIA and opening ended sessionId auto-loads post-session report',async({page})=>{
 await auth(page,teacher);
 await page.addInitScript(()=>{
  sessionStorage.setItem('almeaa:classroom:pin:session-1','654321');
  sessionStorage.setItem('almeaa:xapi:classroom',JSON.stringify([{
   id:'stmt-local-dup-join',timestamp:new Date().toISOString(),
   actor:{name:'سارة',account:{homePage:'https://almeaa.com/users',name:'student-1'}},
   verb:{id:'http://adlnet.gov/expapi/verbs/launched',display:{'ar-SA':'انضم للحصة الذكية','en-US':'launched'}},
   object:{id:'https://almeaa.com/classroom/sessions/session-1'}
  }]));
 });
 await page.route('**/api/v1/schools/teacher-workspace',route=>json(route,{
  personas:{platformTrainer:false,schoolTeacher:true},
  schools:[{schoolId:'school-1',schoolName:'مدرسة المئة',source:'membership',assignments:[{
   assignmentId:'assignment-1',classId:'class-1',className:'الصف الأول',subjectId:'subject-1',studentCount:1
  }]}]
 }));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=core',route=>json(route,{
  paths:[{id:'path-1',code:'PATH',name:'المسار'}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MATH',name:'الرياضيات'}]
 }));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=full',route=>json(route,{paths:[],subjects:[],skills:[]}));
 await page.route('**/api/v1/schools/school-1/roster?**',route=>json(route,{
  members:[{userId:'student-1',name:'سارة',email:'sara@school.test',status:'active',roles:['student'],classIds:['class-1']}],
  pagination:{page:1,limit:100,total:1,totalPages:1}
 }));
 const endedSession={...baseSession,status:'ended',endedAt:'2026-09-28T09:10:00Z'};
 await page.route('**/api/v1/classroom/teacher/sessions',route=>json(route,{sessions:[endedSession]}));
 await page.route('**/api/v1/classroom/questions*',route=>json(route,{items:[],page:1,limit:30,hasMore:false}));
 await page.route('**/api/v1/classroom/sessions/session-1/report',route=>json(route,{
  report:{
   sessionId:'session-1',schoolId:'school-1',classId:'class-1',subjectId:'subject-1',teacherId:'teacher-1',status:'ended',
   startedAt:'2026-09-28T09:01:00Z',endedAt:'2026-09-28T09:10:00Z',durationMinutes:9,
   roster:{expected:1,joined:1,absentFromSession:0,present:1,late:0,absent:0,excused:0},
   attendance:[{studentId:'student-1',studentName:'سارة',status:'present',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'qr',attendanceOverriddenBy:'',attendanceOverriddenAt:null}],
   batches:[],questions:[],totals:{responses:1,correct:1}
  },finalizedAt:'2026-09-28T09:10:00Z'
 }));
 await page.route('**/api/v1/classroom/remedial-schedules*',route=>json(route,{schedules:[]}));
 await page.route('**/api/v1/classroom/sessions/session-1/xapi',route=>json(route,{statements:[{
  id:'pg-join-session-1-student-1',timestamp:new Date().toISOString(),
  actor:{name:'سارة',account:{homePage:'https://almeaa.com/users',name:'student-1'}},
  verb:{id:'http://adlnet.gov/expapi/verbs/launched',display:{'ar-SA':'انضم للحصة الذكية','en-US':'launched'}},
  object:{id:'https://almeaa.com/classroom/sessions/session-1',definition:{name:{'ar-SA':'حصة تفاعلية #session-1'}}}
 }]}));

 await page.goto('/school-teacher-dashboard/classroom?schoolId=school-1&assignmentId=assignment-1&sessionId=session-1');
 await expect(page.getByRole('heading',{name:'التقرير النهائي'})).toBeVisible();
 await page.getByTitle('عرض باركود QR').click();
 const qrDialog=page.getByRole('dialog',{name:'رمز الانضمام السريع للحصة'});
 await expect(qrDialog).toBeVisible();
 await expect(qrDialog).toHaveAttribute('aria-modal','true');
 await qrDialog.getByRole('button',{name:'إغلاق'}).click();
 await expect(qrDialog).toHaveCount(0);
 await page.getByRole('button',{name:'سجل نشاط xAPI'}).click();
 await expect(page.getByText('انضم للحصة الذكية',{exact:true})).toHaveCount(1);
});

test('M4 student tools: hand raise, live poll vote, whiteboard sync & revealed StepSolutionPlayer',async({page})=>{
 await auth(page,student);
 await page.setViewportSize({width:390,height:844});
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 const live={...baseSession,status:'live',activeBatchId:'batch-1',activeQuestionOrdinal:0,revision:3,startedAt:'2026-09-28T09:01:00Z'};
 let handRaised=false;
 let myVote:number|null=null;
 await page.route('**/api/v1/classroom/sessions/session-1/join',route=>json(route,{participant:{sessionId:'session-1',studentId:'student-1',joinedAt:'2026-09-28T09:01:00Z',joinedMethod:'dashboard_cta',attendanceStatus:'present'},session:live}));
 await page.route('**/api/v1/classroom/sessions/session-1/current',route=>json(route,{state:{
  sessionId:'session-1',status:'live',publishedMode:'single',activeBatchId:'batch-1',activeQuestionOrdinal:0,challenge:null,
  questions:[{ordinal:0,questionId:'question-1',questionVersion:3,text:'ما ناتج ٣ + ٥؟',imageAssetId:'',imageAlt:'',optionsEmbeddedInImage:false,options:[{index:0,text:'٧',assetId:''},{index:1,text:'٨',assetId:''}],difficulty:'easy',revealed:true,correctOptionIndex:1,explanation:'١. نجمع ٣ + ٥\n٢. النتيجة النهائية: ٨',selectedOptionIndex:1}]
 }}));
 await page.route('**/api/v1/classroom/sessions/session-1/whiteboard',route=>json(route,{whiteboard:{sessionId:'session-1',theme:'dark_chalkboard',elements:[{id:'t1',tool:'text',color:'#ffffff',strokeWidth:4,startX:40,startY:40,text:'شرح السبورة'},{id:'f1',tool:'formula',color:'#ffffff',strokeWidth:4,startX:60,startY:60,formula:'<img src=x onerror=window.whiteboardAttack=1>'}],revision:2,updatedBy:'teacher-1',updatedAt:new Date().toISOString()}}));
 await page.route('**/api/v1/classroom/sessions/session-1/hand-raise',async route=>{
  const method=route.request().method();
  if(method==='POST'){handRaised=true;return json(route,{raised:true,studentId:'student-1',raisedAt:new Date().toISOString()});}
  if(method==='DELETE'){handRaised=false;return json(route,{raised:false,studentId:'student-1'});}
  return json(route,{raisedHands:[],rows:[],myHandRaised:handRaised});
 });
 await page.route('**/api/v1/classroom/sessions/session-1/polls/active',route=>json(route,{poll:{id:'poll-1',sessionId:'session-1',type:'options_2',prompt:'هل الحل مفهوم؟',options:['نعم','أحتاج إعادة'],correctOptionIndex:null,timeLimitSeconds:45,status:'active',startedAt:new Date().toISOString(),closedAt:null,counts:{'0':myVote===0?1:0,'1':myVote===1?1:0},totalVotes:myVote===null?0:1,myVote}}));
 await page.route('**/api/v1/classroom/sessions/session-1/polls/poll-1/vote',route=>{
  const body=route.request().postDataJSON() as{optionIndex:number};
  myVote=body.optionIndex;
  return json(route,{poll:{id:'poll-1',sessionId:'session-1',type:'options_2',prompt:'هل الحل مفهوم؟',options:['نعم','أحتاج إعادة'],correctOptionIndex:null,timeLimitSeconds:45,status:'active',startedAt:new Date().toISOString(),closedAt:null,counts:{'0':1,'1':0},totalVotes:1,myVote}});
 });

 await page.goto('/classroom/session-1');
 await expect(page.getByRole('heading',{name:'الحصة التفاعلية'})).toBeVisible();
 await page.getByRole('button',{name:'طلب المشاركة'}).click();
 await expect(page.getByRole('button',{name:'يدك مرفوعة ✋'})).toBeVisible();
 await expect(page.getByTestId('student-live-poll')).toContainText('هل الحل مفهوم؟');
 await page.getByRole('button',{name:'نعم'}).click();
 await expect.poll(()=>myVote).toBe(0);

 await page.getByRole('button',{name:'شرح الحل (خطوة بخطوة)'}).click();
 await expect(page.getByText('نجمع ٣ + ٥')).toBeVisible();
 await expect(page.getByText('2x + 10 = 30')).toHaveCount(0);

 await page.getByRole('button',{name:'سبورة المعلم'}).click();
 await expect(page.locator('canvas')).toBeVisible();
 await expect(page.locator('[data-testid="classroom-whiteboard"] img[src="x"]')).toHaveCount(0);
 expect(await page.evaluate(()=> (window as { whiteboardAttack?: number }).whiteboardAttack)).toBeUndefined();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
 expect(overflow).toBeLessThanOrEqual(2);
});

test('projector question mode renders complete pinned content while preserving private responses and reveal policy',async({page})=>{
 await auth(page,teacher);
 await page.routeWebSocket('**/api/v1/classroom/sessions/**/stream',()=>{});
 const img='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="200" height="120" fill="gray"/></svg>');
 const q={ordinal:0,questionId:'synth-1',questionVersion:7,pathCode:'QDR-QNT',text:'أوجد العدد 27',passage:'قطعة مستقلة',imageAssetId:img,imageAlt:'رسم الاختبار',learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'context',showOptionText:false},optionsEmbeddedInImage:false,options:[{index:3,text:'محتوى مخفي',assetId:img},{index:1,text:'محتوى مخفي آخر',assetId:''}],difficulty:'medium',revealed:false,correctOptionIndex:null,explanation:'شرح لا يظهر قبل الكشف',selectedOptionIndex:null};
 const aggregate={sessionId:'session-1',status:'live',activeBatchId:'batch-1',activeQuestionOrdinal:0,joinedCount:9,questions:[{ordinal:0,questionId:q.questionId,responseCount:7,correctCount:4,distribution:{'3':3,'1':4}}]};
 await page.route('**/api/v1/classroom/sessions/session-1/presentation',r=>json(r,{presentation:{...aggregate,publishedMode:'single',questions:[q],aggregate,challenge:null}}));
 await page.route('**/api/v1/classroom/sessions/session-1/presentation?view=projector',r=>json(r,{status:'live',progress:[{studentId:'synth-student',studentName:'طالب محجوب',answered:1,expected:1}]}));
 await page.goto('/classroom/session-1/projector');
 await page.getByRole('button',{name:'السؤال',exact:true}).click();
 for(const width of [390,820,1440]){
   await page.setViewportSize({width,height:844});
   await expect(page.getByText('قطعة مستقلة',{exact:true})).toBeVisible();
   await expect(page.getByRole('img',{name:'رسم الاختبار'})).toBeVisible();
   await expect(page.getByRole('img',{name:/صورة الخيار/})).toBeVisible();
   await expect(page.getByText('محتوى مخفي',{exact:true})).toHaveCount(0);
   await expect(page.getByText('طالب محجوب',{exact:true})).toHaveCount(0);
   await expect(page.getByText('شرح لا يظهر قبل الكشف')).toHaveCount(0);
   await expect(page.getByText(/إجابات مسجلة: 7/)).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
 }
});
