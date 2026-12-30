import { expect,test,type Page } from '@playwright/test';

const teacher={id:'teacher-page',name:'معلم اختبار',roles:['teacher'],role:'teacher',status:'active'};
const school={schoolId:'school-a',schoolName:'مدرسة ألف',source:'membership',assignments:[
 {assignmentId:'a-math',classId:'class-a',className:'الفصل ألف',subjectId:'math',studentCount:130},
 {assignmentId:'a-science',classId:'class-a',className:'الفصل ألف',subjectId:'science',studentCount:130},
 {assignmentId:'b-math',classId:'class-b',className:'الفصل باء',subjectId:'math',studentCount:20},
]};
const make=(classId:string,count:number)=>Array.from({length:count},(_,i)=>({userId:`${classId}-${i+1}`,name:`طالب ${classId==='class-a'?'ألف':'باء'} ${String(i+1).padStart(3,'0')}`,email:'',roles:['student'],status:'active',classIds:[classId]}));
const members={'class-a':make('class-a',130),'class-b':make('class-b',20)};
async function fixture(page:Page){
 const reads:{classId:string;search:string;page:number;limit:number}[]=[];
 await page.route('**/api/v1/auth/me',r=>r.fulfill({json:{user:teacher}}));
 await page.route('**/api/v1/schools/teacher-workspace',r=>r.fulfill({json:{personas:{platformTrainer:false,schoolTeacher:true},schools:[school]}}));
 await page.route('**/api/v1/classroom/teacher/sessions*',r=>r.fulfill({json:{sessions:[]}}));
 await page.route('**/api/v1/assessments*',r=>r.fulfill({json:{items:[],page:1,limit:25,hasMore:false}}));
 await page.route('**/api/v1/schools/school-a/roster?*',r=>{
  const params=new URL(r.request().url()).searchParams;
  const classId=params.get('classId')||'',search=params.get('search')||'',page=Number(params.get('page')),limit=Number(params.get('limit'));
  reads.push({classId,search,page,limit});
  expect(params.get('role')).toBe('student');expect(params.get('isActive')).toBe('true');
  const filtered=(members[classId as keyof typeof members]??[]).filter(m=>m.name.includes(search));
  return r.fulfill({json:{members:filtered.slice((page-1)*limit,page*limit),pagination:{page,limit,total:filtered.length,totalPages:Math.ceil(filtered.length/limit)}}});
 });
 return reads;
}

test('overview roster requests one class page, searches all students server-side, and keeps class membership KPI',async({page})=>{
 const reads=await fixture(page);
 await page.setViewportSize({width:390,height:844});await page.goto('/school-teacher-dashboard?schoolId=school-a');
 await expect(page.getByText('طالب ألف 001',{exact:true})).toBeVisible();
 expect(reads).toEqual([{classId:'class-a',search:'',page:1,limit:20}]);
 await expect(page.getByText('طالب ألف 021',{exact:true})).toHaveCount(0);
 await expect(page.getByText('طلاب فصولي',{exact:true}).locator('xpath=../..')).toContainText('150');
 await page.getByRole('button',{name:'الصفحة التالية للطلاب'}).click();
 await expect(page.getByText('طالب ألف 021',{exact:true})).toBeVisible();
 await expect(page.getByText('طالب ألف 001',{exact:true})).toHaveCount(0);
 const search=page.getByLabel('بحث عن طالب في الفصل');await search.fill('طالب ألف 121');
 await expect(page.getByText('طالب ألف 021',{exact:true})).toHaveCount(0);
 await expect(page.getByText('طالب ألف 121',{exact:true})).toBeVisible();
 expect(reads.at(-1)).toMatchObject({classId:'class-a',search:'طالب ألف 121',page:1,limit:20});
 await page.getByLabel('الفصل في قائمة الطلاب').selectOption('class-b');
 await expect(page.getByText('طالب باء 001',{exact:true})).toBeVisible();
 await expect(page.getByText('طالب ألف 121',{exact:true})).toHaveCount(0);
 expect(reads.at(-1)).toMatchObject({classId:'class-b',search:'',page:1,limit:20});
 await expect(page.getByText('طلاب فصولي',{exact:true}).locator('xpath=../..')).toContainText('150');
 const before=reads.length;
 await search.fill('س'.repeat(61));
 await expect(page.getByRole('alert').filter({hasText:'حد البحث 120 بايت'})).toBeVisible();
 await expect(page.getByText('طالب باء 001',{exact:true})).toHaveCount(0);
 expect(reads).toHaveLength(before);
 await page.getByRole('button',{name:'اختباراتي وتكليفاتي',exact:true}).click();
 await expect(page.getByTestId('teacher-assessments-manager')).toBeVisible();
 expect(reads).toHaveLength(before);
 for(const width of [390,820,1440]){await page.setViewportSize({width,height:900});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
});

test('appreciation requires explicit class, can find later learners, and revokes print and copy when search changes',async({page})=>{
 const reads=await fixture(page);
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=certificates');
 await expect(page.getByRole('button',{name:/فتح قالب شهادة تقدير/})).toBeVisible();expect(reads).toHaveLength(0);
 await page.getByRole('button',{name:/فتح قالب شهادة تقدير/}).click();
 const dialog=page.getByRole('dialog',{name:'قالب شهادة تقدير صفي'});await expect(dialog).toBeVisible();expect(reads).toHaveLength(0);
 await dialog.getByLabel('الفصل في قالب التقدير').selectOption('class-a');
 await expect(dialog.getByLabel('اختيار الطالب المكرم').locator('option')).toHaveCount(21);
 expect(reads).toEqual([{classId:'class-a',search:'',page:1,limit:20}]);
 await dialog.getByRole('button',{name:'الصفحة التالية للطلاب'}).click();
 await dialog.getByLabel('اختيار الطالب المكرم').selectOption('class-a-21');
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeEnabled();
 await dialog.getByLabel('بحث عن طالب للتقدير').fill('طالب ألف 121');
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
 await expect(dialog.getByRole('button',{name:'نسخ نص تهنئة للواتساب'})).toBeDisabled();
 await expect(page.locator('#teacher-appreciation-print')).toHaveCount(0);
 await dialog.getByLabel('اختيار الطالب المكرم').selectOption('class-a-121');
 await expect(page.locator('#printable-certificate')).toContainText('طالب ألف 121');
 await expect(page.locator('#printable-certificate')).not.toContainText('طالب ألف 021');
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeEnabled();
 expect(reads.at(-1)).toMatchObject({classId:'class-a',search:'طالب ألف 121',page:1,limit:20});
 await dialog.getByLabel('الفصل في قالب التقدير').selectOption('class-b');
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
 await expect(page.locator('#printable-certificate')).not.toContainText('طالب ألف 121');
});

test('class filter A to B to A ignores a delayed roster and never selects a mismatched response',async({page})=>{
 await fixture(page);
 let first=true,release!:()=>void;
 const delayed=new Promise<void>(r=>{release=r});
 const makeReply=(classId:string,name:string,id:string)=>({members:[{userId:id,name,email:'',roles:['student'],status:'active',classIds:[classId]}],pagination:{page:1,limit:20,total:1,totalPages:1}});
 await page.route('**/api/v1/schools/school-a/roster?*',async r=>{
  const params=new URL(r.request().url()).searchParams;
  if(params.get('classId')==='class-a'&&first){first=false;await delayed;await r.fulfill({json:makeReply('class-a','طالب قديم متأخر','old-a')}).catch(()=>{});return;}
  if(params.get('classId')==='class-b'){return r.fulfill({json:makeReply('class-a','طالب خارج الفصل','bad-b')});}
  if(params.get('search')==='بيانات تالفة'){const bad=makeReply('class-a','طالب بتعداد غير صحيح','bad-count');return r.fulfill({json:{...bad,pagination:{page:1,limit:20,total:0,totalPages:1}}});}
  return r.fulfill({json:makeReply('class-a','طالب ألف محدث','new-a')});
 });
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=certificates');
 await page.getByRole('button',{name:/فتح قالب شهادة تقدير/}).click();
 const dialog=page.getByRole('dialog',{name:'قالب شهادة تقدير صفي'});
 const classPicker=dialog.getByLabel('الفصل في قالب التقدير');
 await classPicker.selectOption('class-a');await expect.poll(()=>first).toBe(false);
 await classPicker.selectOption('class-b');await expect(dialog.getByRole('alert')).toContainText('تعذر تحميل القائمة');
 await expect(dialog).not.toContainText('طالب خارج الفصل');await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
 await classPicker.selectOption('class-a');await dialog.getByLabel('اختيار الطالب المكرم').selectOption('new-a');
 release();await expect(page.locator('#printable-certificate')).toContainText('طالب ألف محدث');
 await expect(dialog.getByLabel('اختيار الطالب المكرم').locator('option')).toHaveCount(2);
 await expect(dialog).not.toContainText('طالب قديم متأخر');
 await dialog.getByLabel('بحث عن طالب للتقدير').fill('بيانات تالفة');
 await expect(dialog.getByRole('alert')).toContainText('تعذر تحميل القائمة');
 await expect(dialog).not.toContainText('طالب بتعداد غير صحيح');
 await expect(dialog.getByRole('button',{name:'طباعة قالب التقدير'})).toBeDisabled();
});

test('teacher individual assignment searches only eligible subject classes and keeps explicit selections across pages',async({page})=>{
 const reads=await fixture(page);
 const scoped={...school,assignments:[...school.assignments,{assignmentId:'c-science',classId:'class-c',className:'الفصل جيم',subjectId:'science',studentCount:30}]};
 await page.route('**/api/v1/schools/teacher-workspace',r=>r.fulfill({json:{personas:{platformTrainer:false,schoolTeacher:true},schools:[scoped]}}));
 await page.route('**/api/v1/assessments?*',r=>{
  const own=new URL(r.request().url()).searchParams.get('ownedByMe')==='true';
  return r.fulfill({json:{ownedByMe:own,page:1,limit:20,hasMore:false,items:own?[{id:'published-math',title:'اختبار الرياضيات المنشور',kind:'normal',normalMode:'exam',subjectId:'math',pathId:'path',schoolDraftSchoolId:'school-a',ownerType:'teacher',workflowStatus:'approved',isPublished:true}]:[]}});
 });
 await page.route('**/api/v1/auth/csrf',r=>r.fulfill({json:{csrfToken:'fixture'}}));
 const payloads:unknown[]=[];
 await page.route('**/api/v1/assessments/published-math/assignments',r=>{payloads.push(r.request().postDataJSON());return r.fulfill({status:201,json:{assignment:{id:'fixture-assignment'}}})});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=assessments');
 await page.getByRole('button',{name:'تكليف إضافي'}).click();
 const group=page.getByRole('group',{name:'طلاب محددون (اختياري)'});
 const classPicker=group.getByLabel('الفصل للبحث عن الطلاب فقط');
 await expect(classPicker).toHaveValue('class-a');
 await expect(classPicker.locator('option')).toHaveCount(3);
 await expect(classPicker).not.toContainText('الفصل جيم');
 await group.getByLabel('طالب ألف 001',{exact:true}).check();
 await group.getByRole('button',{name:'الصفحة التالية للطلاب'}).click();
 await group.getByLabel('طالب ألف 021',{exact:true}).check();
 await classPicker.selectOption('class-b');
 await group.getByLabel('طالب باء 001',{exact:true}).check();
 await group.getByRole('button',{name:'إزالة طالب ألف 001'}).click();
 await expect(group.getByText('المحددون: 2.')).toBeVisible();
 await expect(group.getByRole('button',{name:'إزالة طالب ألف 021'})).toBeVisible();
 await expect(group.getByRole('button',{name:'إزالة طالب باء 001'})).toBeVisible();
 expect(reads.every(r=>['class-a','class-b'].includes(r.classId)&&r.limit===20)).toBe(true);
 expect(payloads).toHaveLength(0);
 await page.getByRole('button',{name:/حفظ التكليف/}).click();
 await expect.poll(()=>payloads.length).toBe(1);
 expect(payloads[0]).toMatchObject({schoolId:'school-a',classIds:[],userIds:['class-a-21','class-b-1']});
});

test('teacher must not dispatch an individual assignment when the school changes and returns during CSRF',async({page})=>{
 await fixture(page);
 const other={schoolId:'school-b',schoolName:'مدرسة باء',source:'membership',assignments:[{assignmentId:'other-math',classId:'class-other',className:'الفصل الآخر',subjectId:'math',studentCount:1}]};
 await page.route('**/api/v1/schools/teacher-workspace',r=>r.fulfill({json:{personas:{platformTrainer:false,schoolTeacher:true},schools:[school,other]}}));
 await page.route('**/api/v1/assessments?*',r=>{const own=new URL(r.request().url()).searchParams.get('ownedByMe')==='true';return r.fulfill({json:{ownedByMe:own,page:1,limit:20,hasMore:false,items:own?[{id:'published-math',title:'اختبار الرياضيات المنشور',kind:'normal',normalMode:'exam',subjectId:'math',pathId:'path',schoolDraftSchoolId:'school-a',ownerType:'teacher',workflowStatus:'approved',isPublished:true}]:[]}})});
 let csrfStarted=false,release!:()=>void,posts=0;
 const hold=new Promise<void>(resolve=>{release=resolve});
 await page.route('**/api/v1/auth/csrf',async r=>{csrfStarted=true;await hold;return r.fulfill({json:{csrfToken:'delayed-fixture'}})});
 await page.route('**/api/v1/assessments/published-math/assignments',r=>{posts++;return r.fulfill({status:201,json:{assignment:{id:'unexpected'}}})});
 await page.goto('/school-teacher-dashboard?schoolId=school-a&tab=assessments');
 await page.getByRole('button',{name:'تكليف إضافي'}).click();
 await page.getByRole('group',{name:'طلاب محددون (اختياري)'}).getByLabel('طالب ألف 001',{exact:true}).check();
 await page.getByRole('button',{name:/حفظ التكليف/}).click();await expect.poll(()=>csrfStarted).toBe(true);
 await page.evaluate(()=>{const url=new URL(location.href);url.searchParams.set('schoolId','school-b');history.pushState(history.state,'',url);dispatchEvent(new PopStateEvent('popstate',{state:history.state}))});
 await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-b');
 await page.evaluate(()=>{const url=new URL(location.href);url.searchParams.set('schoolId','school-a');history.pushState(history.state,'',url);dispatchEvent(new PopStateEvent('popstate',{state:history.state}))});
 await expect(page.getByLabel('المدرسة الحالية')).toHaveValue('school-a');
 await expect(page.getByRole('button',{name:/حفظ التكليف/})).toHaveCount(0);
 const delivered=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/auth/csrf');release();await delivered;
 // Give the already released continuation its microtask/HTTP turn.
 await page.waitForTimeout(250);
 expect(posts).toBe(0);
});
